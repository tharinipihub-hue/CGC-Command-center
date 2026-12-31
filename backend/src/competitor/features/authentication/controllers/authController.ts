import { NextFunction, Request, Response } from 'express';
import { env } from '../../../shared/config/env';
import { HttpError } from '../../../shared/middleware/errorHandler';
import { createUserSchema, loginSchema, passwordChangeSchema, passwordResetSchema, updateUserSchema } from '../schemas/authSchemas';
import { authService, authTokenTtlSeconds } from '../services/authService';
import { success } from '../../../shared/utils/apiResponse';

const cookieOptions = `HttpOnly; SameSite=Lax; Path=/; Max-Age=${authTokenTtlSeconds}${env.nodeEnv === 'production' ? '; Secure' : ''}`;

export const authController = {
  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) { next(new HttpError(400, 'Enter a valid email and password.')); return; }
    try {
      const result = await authService.authenticate(parsed.data.email, parsed.data.password);
      if (!result) { next(new HttpError(401, 'Email or password is incorrect.')); return; }
      res.setHeader('Set-Cookie', `sci_access=${encodeURIComponent(result.token)}; ${cookieOptions}`);
      success(res, { user: result.user }, 'Signed in successfully.');
    } catch (error) { next(error); }
  },

  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    if (req.authUser?.authSource === 'command_centre') {
      next(new HttpError(409, 'Sign out through the Command Centre to end your shared session.'));
      return;
    }
    try { await authService.revokeSessions(req.authUser!.id); }
    catch (error) { next(error); return; }
    res.setHeader('Set-Cookie', `sci_access=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${env.nodeEnv === 'production' ? '; Secure' : ''}`);
    success(res, null, 'Signed out.');
  },

  me(req: Request, res: Response): void {
    success(res, { user: req.authUser }, 'Current account loaded.');
  },

  async createUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) { next(new HttpError(400, 'Provide a valid email, display name, password (12+ characters), and role.')); return; }
    try {
      const user = await authService.createUser(parsed.data, req.authUser!.role);
      success(res, { user }, 'User account created.', 201);
    } catch (error) {
      if (error instanceof Error && error.message === 'Your role cannot create an account with that role.') {
        next(new HttpError(403, error.message));
        return;
      }
      if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
        next(new HttpError(409, 'An account with this email already exists.'));
        return;
      }
      next(error);
    }
  },

  async updateUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) { next(new HttpError(400, parsed.error.issues[0]?.message ?? 'Provide valid account details.')); return; }
    try {
      const result = await authService.updateUser(String(req.params.id || ''), req.authUser!.id, parsed.data);
      if (result.status !== 'updated') {
        const message = result.status === 'not_found' ? 'User account not found.' : result.status === 'last_super_admin' ? 'The last active Super Admin cannot be demoted.' : 'You cannot change your own role.';
        const status = result.status === 'not_found' ? 404 : 409;
        next(new HttpError(status, message));
        return;
      }
      success(res, { user: result.user }, 'User account updated.');
    } catch (error) { next(error); }
  },

  async resetUserPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = passwordResetSchema.safeParse(req.body);
    if (!parsed.success) { next(new HttpError(400, parsed.error.issues[0]?.message ?? 'Provide a valid password.')); return; }
    try {
      const result = await authService.resetUserPassword(String(req.params.id || ''), req.authUser!.id, parsed.data.newPassword);
      if (result !== 'reset') {
        next(new HttpError(result === 'not_found' ? 404 : 400, result === 'not_found' ? 'User account not found.' : 'Use the password change form to update your own password.'));
        return;
      }
      success(res, { user: { id: String(req.params.id) } }, 'Password reset. The user must sign in with the new password.');
    } catch (error) { next(error); }
  },

  async changeOwnPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    if (req.authUser?.authSource === 'command_centre') {
      next(new HttpError(409, 'Change your password in Command Centre Settings.'));
      return;
    }
    const parsed = passwordChangeSchema.safeParse(req.body);
    if (!parsed.success) { next(new HttpError(400, parsed.error.issues[0]?.message ?? 'Provide a valid current and new password.')); return; }
    try {
      const result = await authService.changeOwnPassword(req.authUser!.id, parsed.data.currentPassword, parsed.data.newPassword);
      if (!result) { next(new HttpError(400, 'Current password is incorrect.')); return; }
      res.setHeader('Set-Cookie', `sci_access=${encodeURIComponent(result.token)}; ${cookieOptions}`);
      success(res, { user: result.user }, 'Password changed successfully.');
    } catch (error) { next(error); }
  },

  async listUsers(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const users = await authService.listUsers();
      success(res, { items: users }, 'User accounts loaded.');
    } catch (error) { next(error); }
  },

  async deactivateUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    const userId = String(req.params.id || '');
    if (!/^[a-f\d]{24}$/i.test(userId)) {
      next(new HttpError(400, 'Provide a valid user ID.'));
      return;
    }
    try {
      const result = await authService.deactivateUser(userId, req.authUser!.id);
      if (result.status !== 'removed') {
        if (result.status === 'not_found') { next(new HttpError(404, 'User account not found.')); return; }
        if (result.status === 'cannot_remove_self') { next(new HttpError(400, 'You cannot deactivate your own account.')); return; }
        next(new HttpError(409, 'The last active Super Admin account cannot be deactivated.'));
        return;
      }
      success(res, { user: result.user }, 'User account deactivated.');
    } catch (error) { next(error); }
  },
};
