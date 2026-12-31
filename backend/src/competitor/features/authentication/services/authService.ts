import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { env } from '../../../shared/config/env';
import { UserRole } from '../models/User';
import { userRepository } from '../repositories/userRepository';
import { canCreateAccount } from './permissionService';
import { passwordSchema } from '../schemas/authSchemas';

const SCRYPT_BYTES = 64;
const TOKEN_TTL_SECONDS = 8 * 60 * 60;
const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const ACCOUNT_LOCK_MS = 15 * 60 * 1000;

export function nextFailedLoginState(failedAttempts: number, now = Date.now()): { failedAttempts: number; lockUntil: Date | null } {
  const nextCount = failedAttempts + 1;
  return nextCount >= MAX_FAILED_LOGIN_ATTEMPTS
    ? { failedAttempts: 0, lockUntil: new Date(now + ACCOUNT_LOCK_MS) }
    : { failedAttempts: nextCount, lockUntil: null };
}

function signingSecret(): string {
  if (!env.auth.jwtSecret || env.auth.jwtSecret.length < 32) {
    throw new Error('Authentication is not configured. Set AUTH_JWT_SECRET to a random value of at least 32 characters.');
  }
  return env.auth.jwtSecret;
}

function hashPassword(password: string, salt = randomBytes(16).toString('hex')): { salt: string; hash: string } {
  return { salt, hash: scryptSync(password, salt, SCRYPT_BYTES).toString('hex') };
}

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  authSource?: 'competitor' | 'command_centre';
}

export function publicUser(user: { _id: unknown; email: string; displayName: string; role: UserRole }): AuthUser {
  return { id: String(user._id), email: user.email, displayName: user.displayName, role: user.role, authSource: 'competitor' };
}

function signToken(userId: string, sessionVersion: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ sub: userId, ver: sessionVersion, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS })).toString('base64url');
  const unsigned = `${header}.${payload}`;
  const signature = createHmac('sha256', signingSecret()).update(unsigned).digest('base64url');
  return `${unsigned}.${signature}`;
}

export function verifyToken(token: string): { userId: string; sessionVersion: number } | null {
  try {
    const [header, payload, signature, extra] = token.split('.');
    if (!header || !payload || !signature || extra) return null;
    const unsigned = `${header}.${payload}`;
    const expected = createHmac('sha256', signingSecret()).update(unsigned).digest();
    const actual = Buffer.from(signature, 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const parsedHeader = JSON.parse(Buffer.from(header, 'base64url').toString()) as { alg?: string };
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString()) as { sub?: unknown; ver?: unknown; exp?: unknown };
    if (parsedHeader.alg !== 'HS256' || typeof claims.sub !== 'string' || typeof claims.ver !== 'number' || typeof claims.exp !== 'number' || claims.exp <= Date.now() / 1000) return null;
    return { userId: claims.sub, sessionVersion: claims.ver };
  } catch {
    return null;
  }
}

export class AuthService {
  async authenticate(email: string, password: string): Promise<{ user: AuthUser; token: string } | null> {
    const user = await userRepository.findForAuthentication(email);
    if (!user) {
      // Keep missing-account and wrong-password paths closer in cost.
      hashPassword(password, 'fixed-invalid-account-salt');
      return null;
    }
    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
      hashPassword(password, user.passwordSalt);
      return null;
    }
    const candidate = hashPassword(password, user.passwordSalt).hash;
    const expected = Buffer.from(user.passwordHash, 'hex');
    const actual = Buffer.from(candidate, 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      const failedState = nextFailedLoginState(user.failedLoginAttempts ?? 0);
      user.failedLoginAttempts = failedState.failedAttempts;
      user.lockUntil = failedState.lockUntil;
      await user.save();
      return null;
    }
    if ((user.failedLoginAttempts ?? 0) > 0 || user.lockUntil) {
      user.failedLoginAttempts = 0;
      user.lockUntil = null;
      await user.save();
    }
    const sessionVersion = user.sessionVersion ?? 0;
    if (user.sessionVersion === undefined) {
      user.sessionVersion = sessionVersion;
      await user.save();
    }
    return { user: publicUser(user), token: signToken(String(user._id), sessionVersion) };
  }

  async createUser(input: { email: string; displayName: string; password: string; role: UserRole }, creatorRole: UserRole): Promise<AuthUser> {
    if (!canCreateAccount(creatorRole, input.role)) throw new Error('Your role cannot create an account with that role.');
    const credentials = hashPassword(input.password);
    const user = await userRepository.create({ email: input.email, displayName: input.displayName, role: input.role, passwordSalt: credentials.salt, passwordHash: credentials.hash });
    return publicUser(user);
  }

  async updateUser(userId: string, actorId: string, input: { displayName?: string; role?: UserRole }): Promise<
    | { status: 'updated'; user: AuthUser }
    | { status: 'not_found' | 'cannot_change_self_role' | 'last_super_admin' }
  > {
    const target = await userRepository.findById(userId);
    if (!target || !target.active) return { status: 'not_found' };
    if (input.role && String(target._id) === actorId) return { status: 'cannot_change_self_role' };
    if (input.role && target.role === 'super_admin' && input.role !== 'super_admin') {
      const activeSuperAdmins = await userRepository.countActiveSuperAdmins();
      if (activeSuperAdmins <= 1) return { status: 'last_super_admin' };
    }
    if (input.displayName !== undefined) target.displayName = input.displayName;
    if (input.role && input.role !== target.role) {
      await userRepository.setRole(target, input.role);
      target.sessionVersion += 1;
    }
    await target.save();
    return { status: 'updated', user: publicUser(target) };
  }

  async resetUserPassword(userId: string, actorId: string, newPassword: string): Promise<'reset' | 'not_found' | 'cannot_reset_self'> {
    if (userId === actorId) return 'cannot_reset_self';
    const target = await userRepository.findById(userId);
    if (!target || !target.active) return 'not_found';
    const credentials = hashPassword(newPassword);
    target.passwordSalt = credentials.salt;
    target.passwordHash = credentials.hash;
    target.sessionVersion += 1;
    target.failedLoginAttempts = 0;
    target.lockUntil = null;
    await target.save();
    return 'reset';
  }

  async changeOwnPassword(userId: string, currentPassword: string, newPassword: string): Promise<{ user: AuthUser; token: string } | null> {
    const user = await userRepository.findForPasswordChange(userId);
    if (!user) return null;
    const candidate = hashPassword(currentPassword, user.passwordSalt).hash;
    const expected = Buffer.from(user.passwordHash, 'hex');
    const actual = Buffer.from(candidate, 'hex');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    const credentials = hashPassword(newPassword);
    user.passwordSalt = credentials.salt;
    user.passwordHash = credentials.hash;
    user.sessionVersion = (user.sessionVersion ?? 0) + 1;
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save();
    return { user: publicUser(user), token: signToken(String(user._id), user.sessionVersion) };
  }

  async listUsers(): Promise<Array<Pick<AuthUser, 'id' | 'email' | 'displayName' | 'role'> & { active: boolean; createdAt: Date }>> {
    const users = await userRepository.listSafe();
    return users.map((user) => ({
      id: String(user._id), email: user.email, displayName: user.displayName,
      role: user.role, active: user.active, createdAt: user.createdAt,
    }));
  }

  async deactivateUser(userId: string, actorId: string): Promise<
    | { status: 'removed'; user: AuthUser }
    | { status: 'not_found' | 'cannot_remove_self' | 'last_super_admin' }
  > {
    const target = await userRepository.findById(userId);
    if (!target) return { status: 'not_found' };
    if (String(target._id) === actorId) return { status: 'cannot_remove_self' };
    if (target.role === 'super_admin' && target.active) {
      const activeSuperAdmins = await userRepository.countActiveSuperAdmins();
      if (activeSuperAdmins <= 1) return { status: 'last_super_admin' };
    }
    target.active = false;
    target.sessionVersion += 1;
    await target.save();
    return { status: 'removed', user: publicUser(target) };
  }

  async findActiveUser(id: string, sessionVersion: number): Promise<AuthUser | null> {
    const user = await userRepository.findActiveSession(id, sessionVersion);
    return user ? publicUser(user) : null;
  }

  async revokeSessions(id: string): Promise<void> {
    await userRepository.revokeSessions(id);
  }

  async ensureSessionVersions(): Promise<void> {
    await userRepository.ensureSessionVersions();
  }

  async migrateLegacyRoles(): Promise<void> {
    await userRepository.migrateLegacyRoles();
  }

  async ensureBootstrapAdmin(): Promise<void> {
    if (!env.auth.bootstrapAdminEmail || !env.auth.bootstrapAdminPassword) return;
    if (!passwordSchema.safeParse(env.auth.bootstrapAdminPassword).success) throw new Error('AUTH_BOOTSTRAP_ADMIN_PASSWORD must be 12–200 characters and include a letter and number.');
    let admin = await userRepository.findByEmail(env.auth.bootstrapAdminEmail);
    if (!admin) {
      const creds = hashPassword(env.auth.bootstrapAdminPassword);
      admin = await userRepository.create({ email: env.auth.bootstrapAdminEmail, displayName: 'Platform Super Admin', role: 'super_admin', passwordSalt: creds.salt, passwordHash: creds.hash });
    }
    if (admin.role === 'admin') {
      await userRepository.setRole(admin, 'super_admin');
    }
    if (admin.role !== 'super_admin' || !admin.active) throw new Error('Configured bootstrap account must be an active super admin.');
    await import('../../competitor-intelligence/models/Analysis').then(({ AnalysisModel }) => AnalysisModel.updateMany({ ownerId: null }, { $set: { ownerId: admin!._id } }).exec());
  }
}

export const authService = new AuthService();
export const authTokenTtlSeconds = TOKEN_TTL_SECONDS;
