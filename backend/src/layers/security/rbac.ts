import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { AppError } from './errors';
import { env } from '../../config/env';

export type Role = 'super_admin' | 'admin' | 'user';

export interface AuthUser {
  id?: string;
  email: string;
  role: Role;
  name?: string;
  tokenVersion?: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signAuthToken(user: AuthUser): string {
  return jwt.sign(user, env.jwtSecret, { expiresIn: '12h' });
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    next(new AppError(401, 'UNAUTHORIZED', 'Missing or invalid Authorization header.'));
    return;
  }
  const token = header.slice(7).trim();
  let decoded: AuthUser;
  try {
    decoded = jwt.verify(token, env.jwtSecret) as AuthUser;
  } catch {
    next(new AppError(401, 'UNAUTHORIZED', 'Invalid or expired authentication token.'));
    return;
  }

  try {
    const { isDatabaseConnected } = await import('../../config/db');
    if (!isDatabaseConnected()) {
      next(new AppError(503, 'DATABASE_UNAVAILABLE', 'Authentication is unavailable until MongoDB is connected.'));
      return;
    }

    const { User } = await import('../../models/User');
    const dbUser = await User.findOne({ email: decoded.email }, { isActive: 1, role: 1, tokenVersion: 1 }).lean();
    if (!dbUser || (dbUser as any).isActive === false) {
      next(new AppError(401, 'ACCOUNT_DEACTIVATED', 'Account is deactivated or no longer active.'));
      return;
    }
    const dbVersion = (dbUser as any).tokenVersion ?? 0;
    const jwtVersion = decoded.tokenVersion ?? 0;
    if (jwtVersion !== dbVersion) {
      next(new AppError(401, 'SESSION_REVOKED', 'Please sign in again.'));
      return;
    }
    decoded.role = dbUser.role as Role;
    req.user = decoded;
    next();
  } catch (error) {
    next(error);
  }
}

export type Permission =
  | 'dashboard:read'
  | 'campaign:create'
  | 'campaign:approve'
  | 'campaign:dispatch'
  | 'campaign:schedule'
  | 'contacts:read'
  | 'contacts:write'
  | 'festivals:read'
  | 'festivals:write'
  | 'festivals:approve'
  | 'users:manage_users'
  | 'users:manage_admins'
  | 'settings:manage'
  | 'profile:self';

export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  super_admin: [
    'dashboard:read',
    'campaign:create',
    'campaign:approve',
    'campaign:dispatch',
    'campaign:schedule',
    'contacts:read',
    'contacts:write',
    'festivals:read',
    'festivals:write',
    'festivals:approve',
    'users:manage_users',
    'users:manage_admins',
    'settings:manage',
    'profile:self',
  ],
  admin: [
    'dashboard:read',
    'campaign:create',
    'campaign:approve',
    'campaign:dispatch',
    'campaign:schedule',
    'contacts:read',
    'contacts:write',
    'festivals:read',
    'festivals:write',
    'festivals:approve',
    'users:manage_users',
    'profile:self',
  ],
  user: [
    'dashboard:read',
    'campaign:create',
    'contacts:read',
    'festivals:read',
    'profile:self',
  ],
};

export function requireRole(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
      return;
    }

    if (!allowedRoles.includes(req.user.role as Role)) {
      next(
        new AppError(
          403,
          'FORBIDDEN',
          `Role '${req.user.role}' does not have permission for this operation.`
        )
      );
      return;
    }

    next();
  };
}

export function requirePermission(...required: Permission[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
      return;
    }
    const role = req.user.role as Role;
    const perms = ROLE_PERMISSIONS[role] || [];
    const hasAll = required.every((p) => perms.includes(p));
    if (!hasAll) {
      next(
        new AppError(
          403,
          'FORBIDDEN',
          `Role '${role}' lacks required permission(s): ${required.join(', ')}`
        )
      );
      return;
    }
    next();
  };
}
