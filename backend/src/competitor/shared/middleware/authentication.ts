import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { AuthUser } from '../../features/authentication/services/authService';
import { HttpError } from './errorHandler';
import { hasPermission, Permission } from '../../features/authentication/services/permissionService';
import { timingSafeEqual } from 'node:crypto';
import { env } from '../config/env';
import { User, resolveAgentPermissions } from '../../../models/User';
import { isDatabaseConnected } from '../../../config/db';
import { env as nurturingEnv } from '../../../config/env';

declare module 'express-serve-static-core' {
  interface Request { authUser?: AuthUser }
}

function requestToken(req: Request): string | null {
  const authorization = req.header('authorization');
  if (authorization?.startsWith('Bearer ')) return authorization.slice(7).trim();
  return null;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = requestToken(req);
  if (!token) {
    next(new HttpError(401, 'Command Centre sign-in required.'));
    return;
  }

  let decoded: { email?: string; tokenVersion?: number };
  try {
    decoded = jwt.verify(token, nurturingEnv.jwtSecret, { algorithms: ['HS256'] }) as {
      email?: string;
      tokenVersion?: number;
    };
  } catch {
    next(new HttpError(401, 'Command Centre session is invalid or expired.'));
    return;
  }

  try {
    const email = typeof decoded.email === 'string' ? decoded.email.toLowerCase().trim() : '';
    if (!email) { next(new HttpError(401, 'Command Centre session is invalid.')); return; }
    if (!isDatabaseConnected()) {
      next(new HttpError(503, 'Authentication is unavailable until MongoDB is connected.'));
      return;
    }
    const platformUser = await User.findOne({ email }).exec();
    if (!platformUser || (platformUser as any).isActive === false) {
      next(new HttpError(401, 'Command Centre account is inactive or no longer exists.'));
      return;
    }
    const currentTokenVersion = (platformUser as any).tokenVersion ?? 0;
    if ((decoded.tokenVersion ?? 0) !== currentTokenVersion) {
      next(new HttpError(401, 'Command Centre session has expired. Please sign in again.'));
      return;
    }
    const role = platformUser.role;
    if (!resolveAgentPermissions(role, platformUser.agentPermissions).competitorIntelligence) {
      next(new HttpError(403, 'Your Command Centre account does not have Competitor Intelligence access.'));
      return;
    }
    req.authUser = {
      id: String(platformUser._id),
      email: platformUser.email,
      displayName: platformUser.name || platformUser.email,
      role,
      authSource: 'command_centre',
    };
    next();
  } catch (error) { next(error); }
}

export function allowRoles(...roles: AuthUser['role'][]): (req: Request, res: Response, next: NextFunction) => void {
  return (req, _res, next) => {
    if (!req.authUser || !roles.includes(req.authUser.role)) {
      next(new HttpError(403, 'Your account role does not allow this action.'));
      return;
    }
    next();
  };
}

export function requirePermission(permission: Permission): (req: Request, res: Response, next: NextFunction) => void {
  return (req, _res, next) => {
    if (req.authUser?.authSource === 'command_centre' && permission.startsWith('account:')) {
      next(new HttpError(403, 'Manage Command Centre accounts in Command Centre Settings.'));
      return;
    }
    if (!req.authUser || !hasPermission(req.authUser.role, permission)) {
      next(new HttpError(403, `Permission required: ${permission}.`));
      return;
    }
    next();
  };
}

export function requireWorkbenchCallbackSecret(req: Request, _res: Response, next: NextFunction): void {
  if (!env.snsWorkbench.callbackSecret) { next(new HttpError(503, 'SNS webhook callback is disabled until SNS_WORKBENCH_CALLBACK_SECRET is configured.')); return; }
  const provided = Buffer.from(req.header('x-webhook-secret') || '');
  const expected = Buffer.from(env.snsWorkbench.callbackSecret);
  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) { next(new HttpError(401, 'Invalid webhook callback secret.')); return; }
  next();
}
