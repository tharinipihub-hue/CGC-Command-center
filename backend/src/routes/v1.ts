import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';
import { sanitizeGeneratedCopy } from '../layers/agent/contentSanitizer';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';

const uploadWhitepaper = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
});
import mongoose from 'mongoose';
import { isDatabaseConnected } from '../config/db';
import { Contact } from '../models/Contact';
import { Festival } from '../models/Festival';
import { User, hashPassword, verifyPassword, resolveAgentPermissions } from '../models/User';
import { Suppression } from '../models/Suppression';
import { CampaignJob } from '../models/CampaignJob';
import { TemplateFolder, SavedTemplate } from '../models/SavedTemplate';
import { AppSettings, getAllowedDomains } from '../models/AppSettings';
import { AuditLog, recordAudit } from '../models/AuditLog';
import { generateViaWorkbench } from '../services/workbenchService';
import { listBrevoTemplates, verifyUnsubscribeToken } from '../services/brevoService';
import { searchTavily } from '../services/tavilyService';
import {
  getLibraryFestivals,
  getLibraryFestivalsForAllCountries,
  getSupportedFestivalCountryCount,
  getSupportedFestivalCountries,
  getUpcomingFestivalsWithCounts,
  listFestivals,
} from '../services/festivalService';
import { getEligibleContactsForFestival } from '../services/segmentationService';
import { processCampaignQueueOnce } from '../workers/queueWorker';
import { env } from '../config/env';
import { AppError, ok } from '../layers/security/errors';
import { validateRequest } from '../layers/security/middleware';
import { getWorkbenchStatus as getCompetitorWorkbenchStatus } from '../competitor/features/competitor-intelligence/integrations/snsWorkbenchService';
import { authenticate, requireRole, signAuthToken } from '../layers/security/rbac';
import {
  createContactSchema,
  dispatchCampaignSchema,
  festivalSchema,
  generateCampaignSchema,
  intelSearchSchema,
  loginSchema,
  scheduleCampaignSchema,
  unsubscribeQuerySchema,
} from '../layers/security/schemas';

const router = Router();

export function campaignJobLookupFilter(id: string) {
  return mongoose.isValidObjectId(id)
    ? { $or: [{ _id: id }, { jobId: id }] }
    : { jobId: id };
}

export function campaignDraftDeleteFilter(id: string) {
  return { ...campaignJobLookupFilter(id), status: 'DRAFT' as const };
}

// --- Static Email Brand Assets (Public) ---
router.get('/assets/square-logo.png', (_req: Request, res: Response, next: NextFunction) => {
  const candidates = [
    path.resolve(__dirname, '../../assets/square-logo.png'),
    path.resolve(process.cwd(), 'assets/square-logo.png'),
  ];
  const filePath = candidates.find((p) => fs.existsSync(p));
  if (!filePath) {
    next(new AppError(404, 'NOT_FOUND', 'Logo asset not found.'));
    return;
  }
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.type('image/png').sendFile(filePath);
});

// --- Health (Public) ---
router.get('/health', (_req: Request, res: Response) => {
  const dbReady = isDatabaseConnected();
  const workbenchConfigured = Boolean(
    process.env.NURTURING_WORKBENCH_WEBHOOK_URL?.trim()
  );
  const competitorWorkbench = getCompetitorWorkbenchStatus();
  res.json(
    ok({
      service: 'sns-nurturing-backend',
      version: 'v1',
      mongodbConnected: dbReady,
      services: {
        mongodb: dbReady ? 'connected' : 'unavailable',
        snsWorkbench: {
          status: competitorWorkbench.state === 'configured' ? 'configured' : 'unavailable',
          message: competitorWorkbench.message,
        },
        nurturingWorkbench: workbenchConfigured ? 'configured' : 'unavailable',
      },
      timestamp: new Date().toISOString(),
    })
  );
});

// --- Auth (Public) ---
router.post('/auth/register', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!isDatabaseConnected()) {
      throw new AppError(
        503,
        'AUTH_DB_UNAVAILABLE',
        'Database is not connected. Configure MONGODB_URI to register users.'
      );
    }

    const email = String(req.body?.email || '').toLowerCase().trim();
    const password = String(req.body?.password || '');
    const name = String(req.body?.name || '').trim() || email.split('@')[0] || 'User';

    if (!email || !email.includes('@')) {
      throw new AppError(400, 'BAD_REQUEST', 'Please provide a valid work email.');
    }
    if (password.length < 6) {
      throw new AppError(400, 'BAD_REQUEST', 'Password must be at least 6 characters.');
    }

    const domain = email.split('@')[1]?.toLowerCase() || '';
    const allowedDomains = await getAllowedDomains();
    if (!allowedDomains.includes(domain)) {
      throw new AppError(
        403,
        'DOMAIN_NOT_ALLOWED',
        `Registration is restricted to: ${allowedDomains.join(', ')}.`
      );
    }

    const existing = await User.findOne({ email });
    if (existing) {
      throw new AppError(409, 'USER_EXISTS', 'An account with this email already exists.');
    }

    const passwordHash = hashPassword(password);
    const created = await User.create({
      email,
      name,
      role: 'user',
      passwordHash,
      isActive: true,
    });

    await recordAudit(email, 'user', 'AUTH_REGISTER', `Self-registered (${domain})`);

    const token = signAuthToken({
      id: String(created._id),
      email: created.email,
      role: created.role,
      name: created.name,
      tokenVersion: (created as any).tokenVersion ?? 0,
    });

    res.status(201).json(
      ok({
        token,
        user: {
          id: String(created._id),
          email: created.email,
          name: created.name,
          role: created.role,
          agentPermissions: resolveAgentPermissions(created.role),
        },
      })
    );
  } catch (err) {
    next(err);
  }
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'TOO_MANY_REQUESTS', message: 'Too many login attempts. Please try again later.' },
  },
});

router.post(
  '/auth/login',
  loginLimiter,
  validateRequest({ body: loginSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const email = String(req.body.email).toLowerCase().trim();
      const password = String(req.body.password);

      if (!isDatabaseConnected()) {
        throw new AppError(
          503,
          'AUTH_DB_UNAVAILABLE',
          'Database is not connected. Configure MONGODB_URI to authenticate users.'
        );
      }

      const user = await User.findOne({ email });
      if (!user || !verifyPassword(password, user.passwordHash)) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
      }

      const token = signAuthToken({
        email: user.email,
        role: user.role,
        tokenVersion: (user as any).tokenVersion ?? 0,
      });
      void recordAudit(user.email, user.role, 'AUTH_LOGIN', 'Signed in');
      res.json(
        ok({
          token,
          user: {
            email: user.email,
            role: user.role,
            name: user.name,
            agentPermissions: resolveAgentPermissions(user.role, (user as any).agentPermissions),
          },
        })
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get('/auth/me', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (isDatabaseConnected() && req.user?.email) {
      const dbUser = await User.findOne({ email: req.user.email }, { passwordHash: 0 }).lean();
      if (dbUser) {
        const resolved = resolveAgentPermissions((dbUser as any).role, (dbUser as any).agentPermissions);
        res.json(ok({ user: { ...dbUser, agentPermissions: resolved } }));
        return;
      }
    }
    res.json(ok({ user: req.user }));
  } catch (err) {
    next(err);
  }
});

router.patch('/auth/profile', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!isDatabaseConnected()) throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
    const name = String(req.body?.name || '').trim();
    if (!name) throw new AppError(400, 'INVALID_INPUT', 'Full name is required.');
    const updated = await User.findOneAndUpdate(
      { email: req.user!.email },
      { $set: { name } },
      { new: true, projection: { passwordHash: 0 } }
    );
    if (!updated) throw new AppError(404, 'NOT_FOUND', 'User not found.');
    res.json(ok({ user: updated }));
  } catch (err) {
    next(err);
  }
});

router.post('/auth/change-password', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!isDatabaseConnected()) throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 8) {
      throw new AppError(400, 'INVALID_INPUT', 'New password must be at least 8 characters.');
    }
    const dbUser = await User.findOne({ email: req.user!.email });
    if (!dbUser) throw new AppError(404, 'NOT_FOUND', 'User not found.');
    if (!verifyPassword(currentPassword, dbUser.passwordHash)) {
      throw new AppError(400, 'INVALID_PASSWORD', 'Current password is incorrect.');
    }
    dbUser.passwordHash = hashPassword(newPassword);
    dbUser.tokenVersion = ((dbUser as any).tokenVersion ?? 0) + 1;
    await dbUser.save();
    void recordAudit(dbUser.email, dbUser.role, 'AUTH_CHANGE_PASSWORD', 'Changed own password');
    res.json(ok({ changed: true, message: 'Password updated. Please sign in again.' }));
  } catch (err) {
    next(err);
  }
});

const forgotPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: { code: 'TOO_MANY_REQUESTS', message: 'Too many reset requests. Please try again later.' },
  },
});

router.post('/auth/forgot-password', forgotPasswordLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const genericMessage = 'If an account with that email exists, a password reset link has been sent.';
    if (!email || !email.includes('@')) {
      res.json(ok({ sent: true, message: genericMessage }));
      return;
    }
    const dbUser = await User.findOne({ email });
    if (dbUser && dbUser.isActive !== false) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      dbUser.resetTokenHash = tokenHash;
      dbUser.resetTokenExpiresAt = new Date(Date.now() + 30 * 60 * 1000);
      await dbUser.save();

      const resetLink = `${env.frontendUrl.replace(/\/$/, '')}/reset-password?token=${rawToken}`;
      if (env.brevoApiKey) {
        await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'api-key': env.brevoApiKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            sender: { email: env.brevoSenderEmail, name: env.brevoSenderName },
            to: [{ email: dbUser.email, name: dbUser.name || dbUser.email }],
            subject: 'Reset your SNS Square password',
            htmlContent: `<p>Hello ${dbUser.name || 'User'},</p><p>Click the link below to reset your password (expires in 30 minutes):</p><p><a href="${resetLink}">${resetLink}</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
          }),
        }).catch(() => {});
      }
    }
    res.json(ok({ sent: true, message: genericMessage }));
  } catch (err) {
    next(err);
  }
});

router.post('/auth/reset-password', forgotPasswordLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const token = String(req.body?.token || '').trim();
    const newPassword = String(req.body?.newPassword || '');
    if (!token) {
      throw new AppError(400, 'INVALID_TOKEN', 'Reset token is required.');
    }
    if (newPassword.length < 8) {
      throw new AppError(400, 'INVALID_INPUT', 'New password must be at least 8 characters.');
    }
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const dbUser = await User.findOne({
      resetTokenHash: tokenHash,
      resetTokenExpiresAt: { $gt: new Date() },
    });
    if (!dbUser) {
      throw new AppError(400, 'INVALID_OR_EXPIRED_TOKEN', 'Reset link is invalid or has expired.');
    }
    dbUser.passwordHash = hashPassword(newPassword);
    dbUser.resetTokenHash = undefined;
    dbUser.resetTokenExpiresAt = undefined;
    dbUser.tokenVersion = ((dbUser as any).tokenVersion ?? 0) + 1;
    await dbUser.save();
    res.json(ok({ reset: true, message: 'Password reset successfully. Please sign in with your new password.' }));
  } catch (err) {
    next(err);
  }
});

// --- User Management (RBAC: Super Admin & Admin) ---
// --- Super Admin: Allowed Domains, Role Transfer & Activity Audit ---
router.get('/settings/domains', authenticate, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const domains = await getAllowedDomains();
    res.json(ok({ domains }));
  } catch (err) {
    next(err);
  }
});

router.put(
  '/settings/domains',
  authenticate,
  requireRole('super_admin'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const raw = Array.isArray(req.body?.domains) ? req.body.domains : [];
      const cleaned: string[] = Array.from(
        new Set<string>(
          raw
            .map((d: unknown) => String(d || '').toLowerCase().trim().replace(/^@/, ''))
            .filter((d: string) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d))
        )
      );
      if (cleaned.length === 0) {
        throw new AppError(400, 'BAD_REQUEST', 'Provide at least one valid domain (e.g. snssquare.com).');
      }
      await AppSettings.findOneAndUpdate(
        { key: 'global' },
        { $set: { allowedDomains: cleaned, updatedBy: req.user?.email || 'super_admin' } },
        { upsert: true }
      );
      await recordAudit(
        req.user?.email || 'super_admin',
        req.user?.role || 'super_admin',
        'DOMAINS_UPDATED',
        `Allowed domains: ${cleaned.join(', ')}`
      );
      res.json(ok({ domains: cleaned }));
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/users/transfer-super-admin',
  authenticate,
  requireRole('super_admin'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const targetUserId = String(req.body?.targetUserId || '').trim();
      if (!targetUserId) {
        throw new AppError(400, 'BAD_REQUEST', 'targetUserId is required.');
      }
      const target = await User.findById(targetUserId);
      if (!target) {
        throw new AppError(404, 'NOT_FOUND', 'Target user not found.');
      }
      if (String(target._id) === String(req.user?.id)) {
        throw new AppError(400, 'BAD_REQUEST', 'You are already the super_admin.');
      }

      await User.findByIdAndUpdate(target._id, { $set: { role: 'super_admin' } });
      await User.findByIdAndUpdate(req.user?.id, { $set: { role: 'admin' } });

      await recordAudit(
        req.user?.email || 'super_admin',
        'super_admin',
        'TRANSFER_SUPER_ADMIN',
        `Transferred super_admin to ${target.email}`
      );

      res.json(ok({ transferredTo: target.email }));
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/audit-logs',
  authenticate,
  requireRole('super_admin', 'admin'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(100).lean();
      res.json(ok({ logs }));
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/users',
  authenticate,
  requireRole('super_admin', 'admin'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        res.json(ok({ users: [] }));
        return;
      }
      const users = await User.find({}, { passwordHash: 0 }).sort({ createdAt: -1 }).lean();
      res.json(
        ok({
          users: users.map((u: any) => ({
            ...u,
            agentPermissions: resolveAgentPermissions(u.role, u.agentPermissions),
          })),
        })
      );
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/users',
  authenticate,
  requireRole('super_admin', 'admin'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const email = String(req.body?.email || '').toLowerCase().trim();
      const password = String(req.body?.password || '');
      const name = String(req.body?.name || '').trim();
      const role = ['super_admin', 'admin', 'user'].includes(req.body?.role)
        ? req.body.role
        : 'user';

      if (!name || !email || !email.includes('@') || password.length < 8) {
        throw new AppError(400, 'INVALID_INPUT', 'Name, valid email, and password (min 8 chars) are required.');
      }

      if (req.user?.role === 'admin' && role !== 'user') {
        throw new AppError(403, 'FORBIDDEN', 'Admin can only create User accounts.');
      }

      const existing = await User.findOne({ email });
      if (existing) {
        throw new AppError(409, 'DUPLICATE_EMAIL', 'An account with this email already exists.');
      }

      const created = await User.create({
        email,
        name,
        role,
        passwordHash: hashPassword(password),
        isActive: true,
      });
      const safeUser = await User.findById(created._id, { passwordHash: 0 }).lean();
      void recordAudit(req.user!.email, req.user!.role, 'USER_CREATE', `Created user ${email} (${role})`);
      res.status(201).json(ok({ user: safeUser }));
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/users/:id',
  authenticate,
  requireRole('super_admin', 'admin'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const target = await User.findById(req.params.id);
      if (!target) throw new AppError(404, 'NOT_FOUND', 'User not found.');

      if (req.user?.role === 'admin') {
        if (target.role !== 'user') {
          throw new AppError(403, 'FORBIDDEN', 'Admin can only manage User accounts.');
        }
        if (req.body?.role && req.body.role !== 'user') {
          throw new AppError(403, 'FORBIDDEN', 'Admin cannot promote users to Admin or Super Admin.');
        }
      }

      if (target.email === req.user?.email && req.body?.role && req.body.role !== target.role) {
        throw new AppError(400, 'SELF_ROLE_CHANGE', 'You cannot change your own role.');
      }

      if (target.role === 'super_admin' && (req.body?.isActive === false || (req.body?.role && req.body.role !== 'super_admin'))) {
        const activeSuperAdmins = await User.countDocuments({ role: 'super_admin', isActive: { $ne: false } });
        if (activeSuperAdmins <= 1) {
          throw new AppError(400, 'LAST_SUPER_ADMIN', 'Cannot deactivate or demote the last active Super Admin.');
        }
      }

      if (typeof req.body?.name === 'string' && req.body.name.trim()) target.name = req.body.name.trim();
      if (['super_admin', 'admin', 'user'].includes(req.body?.role)) target.role = req.body.role;
      if (typeof req.body?.isActive === 'boolean') (target as any).isActive = req.body.isActive;
      if (req.body?.agentPermissions && typeof req.body.agentPermissions === 'object') {
        const current = resolveAgentPermissions(target.role, target.agentPermissions);
        target.agentPermissions = {
          digitalNurturing:
            typeof req.body.agentPermissions.digitalNurturing === 'boolean'
              ? req.body.agentPermissions.digitalNurturing
              : current.digitalNurturing,
          competitorIntelligence:
            typeof req.body.agentPermissions.competitorIntelligence === 'boolean'
              ? req.body.agentPermissions.competitorIntelligence
              : current.competitorIntelligence,
        };
      }
      await target.save();

      const safeUser = await User.findById(target._id, { passwordHash: 0 }).lean();
      void recordAudit(req.user!.email, req.user!.role, 'USER_UPDATE', `Updated user ${target.email}`);
      res.json(
        ok({
          user: safeUser
            ? {
                ...safeUser,
                agentPermissions: resolveAgentPermissions((safeUser as any).role, (safeUser as any).agentPermissions),
              }
            : safeUser,
        })
      );
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/users/:id',
  authenticate,
  requireRole('super_admin', 'admin'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const deleted = await User.findByIdAndDelete(req.params.id);
      if (!deleted) {
        throw new AppError(404, 'NOT_FOUND', 'User not found.');
      }
      res.json(ok({ deletedId: req.params.id }));
    } catch (err) {
      next(err);
    }
  }
);

// --- Contacts (RBAC: viewer+ can read, operator+ can write) ---
router.get(
  '/contacts',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        res.json(ok({ contacts: [], note: 'MongoDB not connected' }));
        return;
      }
      const contacts = await Contact.find().sort({ createdAt: -1 }).lean();
      res.json(ok({ contacts }));
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/contacts',
  authenticate,
  requireRole('super_admin', 'admin'),
  validateRequest({ body: createContactSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const { name, email, company, sector, role, location, phone, city, state, country, website, optIn, suppressed } = req.body;
      const contact = await Contact.findOneAndUpdate(
        { email: email.toLowerCase().trim() },
        {
          name,
          company,
          sector,
          role,
          location,
          phone: phone || '',
          city: city || '',
          state: state || '',
          country: country || location || '',
          website: website || '',
          optIn: optIn !== undefined ? Boolean(optIn) : true,
          suppressed: suppressed !== undefined ? Boolean(suppressed) : false,
        },
        { upsert: true, new: true }
      );
      if (process.env.GOOGLE_SHEETS_WEBHOOK_URL) {
        fetch(process.env.GOOGLE_SHEETS_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'upsert',
            name: contact.name,
            company: contact.company || '',
            email: contact.email,
            role: contact.role || '',
            sector: contact.sector || '',
            location: contact.location || '',
            phone: contact.phone || '',
            city: contact.city || '',
            state: contact.state || '',
            country: contact.country || '',
            website: contact.website || '',
            suppressed: Boolean(contact.suppressed),
          }),
        }).catch(() => {});
      }
      res.status(201).json(ok({ contact }));
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/contacts/:email',
  authenticate,
  requireRole('super_admin', 'admin'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const email = decodeURIComponent(req.params.email).toLowerCase().trim();
      const deleted = await Contact.findOneAndDelete({ email });
      if (!deleted) {
        throw new AppError(404, 'CONTACT_NOT_FOUND', `Contact ${email} not found.`);
      }
      if (process.env.GOOGLE_SHEETS_WEBHOOK_URL) {
        fetch(process.env.GOOGLE_SHEETS_WEBHOOK_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete', email }),
        }).catch(() => {});
      }
      res.json(ok({ deleted: true, email }));
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/contacts/sync-sheets',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      let sheetUrl = String(req.body?.sheetUrl || '').trim();
      if (!sheetUrl || !sheetUrl.startsWith('http')) {
        throw new AppError(400, 'INVALID_URL', 'A valid Google Sheets CSV/Apps Script URL is required.');
      }
      if (sheetUrl.includes('docs.google.com/spreadsheets/d/')) {
        sheetUrl = sheetUrl.replace(/\/edit.*$/, '/export?format=csv');
      }

      const response = await fetch(sheetUrl);
      if (!response.ok) {
        throw new AppError(502, 'SHEETS_FETCH_ERROR', `Google Sheets returned HTTP ${response.status}`);
      }

      const text = await response.text();
      let imported = 0;

      // Support JSON (Apps Script) or CSV (Google Sheets export)
      if (text.trim().startsWith('{') || text.trim().startsWith('[')) {
        const parsed = JSON.parse(text);
        const rows = Array.isArray(parsed) ? parsed : parsed.contacts || parsed.data || [];
        for (const r of rows) {
          const email = String(r.email || r.Email || '').toLowerCase().trim();
          const name = String(r.name || r.Full_Name || r['Full Name'] || email).trim();
          if (!email || !email.includes('@')) continue;
          await Contact.findOneAndUpdate(
            { email },
            {
              name,
              company: String(r.company || r.Company || '').trim(),
              sector: String(r.sector || r.Sector || r.industry || 'None').trim() || 'None',
              role: String(r.role || r.Role || r.designation || 'UNKNOWN').trim() || 'UNKNOWN',
              location: String(r.location || r.Location || 'UNKNOWN').trim(),
              country: String(r.country || r.Country || 'UNKNOWN').trim(),
              state: String(r.state || r.State || 'UNKNOWN').trim(),
              city: String(r.city || r.City || 'UNKNOWN').trim(),
              phone: String(r.phone || r.Phone || r.mobile || r.Mobile || '').replace(/^'/, '').trim(),
              website: String(r.website || r.Website || '').trim(),
              optIn: String(r.status || r.Status || '').toLowerCase().includes('out') ? false : true,
              suppressed: String(r.status || r.Status || '').toLowerCase().includes('out'),
            },
            { upsert: true }
          );
          imported++;
        }
      } else {
        const lines = text.split(/\r?\n/).filter(Boolean);
        if (lines.length > 1) {
          const headers = lines[0].split(',').map((h) => h.trim().toLowerCase().replace(/["']/g, ''));
          const emailIdx = headers.findIndex((h) => h.includes('email'));
          const nameIdx = headers.findIndex((h) => h.includes('name'));
          const companyIdx = headers.findIndex((h) => h.includes('company'));
          const roleIdx = headers.findIndex((h) => h.includes('role') || h.includes('designation'));
          const sectorIdx = headers.findIndex((h) => h.includes('sector') || h.includes('industry'));
          const locationIdx = headers.findIndex((h) => h.includes('location'));
          const countryIdx = headers.findIndex((h) => h.includes('country'));
          const stateIdx = headers.findIndex((h) => h.includes('state'));
          const cityIdx = headers.findIndex((h) => h.includes('city'));
          const phoneIdx = headers.findIndex((h) => h.includes('phone') || h.includes('mobile'));
          const websiteIdx = headers.findIndex((h) => h.includes('website'));
          const statusIdx = headers.findIndex((h) => h.includes('status'));
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
            const email = (emailIdx >= 0 ? cols[emailIdx] : '').toLowerCase().trim();
            const name = (nameIdx >= 0 ? cols[nameIdx] : email).trim();
            const company = (companyIdx >= 0 ? cols[companyIdx] : '').trim();
            const role = (roleIdx >= 0 ? cols[roleIdx] : 'UNKNOWN').trim() || 'UNKNOWN';
            const sector = (sectorIdx >= 0 ? cols[sectorIdx] : 'None').trim() || 'None';
            const location = (locationIdx >= 0 ? cols[locationIdx] : 'UNKNOWN').trim() || 'UNKNOWN';
            const country = (countryIdx >= 0 ? cols[countryIdx] : 'UNKNOWN').trim() || 'UNKNOWN';
            const state = (stateIdx >= 0 ? cols[stateIdx] : 'UNKNOWN').trim() || 'UNKNOWN';
            const city = (cityIdx >= 0 ? cols[cityIdx] : 'UNKNOWN').trim() || 'UNKNOWN';
            const phone = (phoneIdx >= 0 ? cols[phoneIdx] : '').replace(/^'/, '').trim();
            const website = (websiteIdx >= 0 ? cols[websiteIdx] : '').trim();
            const statusStr = (statusIdx >= 0 ? cols[statusIdx] : '').toLowerCase();
            const suppressed = statusStr.includes('out');
            const optIn = !suppressed;
            if (!email || !email.includes('@')) continue;
            await Contact.findOneAndUpdate(
              { email },
              { name, company, role, sector, location, country, state, city, phone, website, optIn, suppressed },
              { upsert: true }
            );
            imported++;
          }
        }
      }

      res.json(ok({ imported }));
    } catch (err) {
      next(err);
    }
  }
);

// --- Web Intelligence (Integration Layer via Backend, RBAC: operator+) ---
router.post(
  '/intel/search',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  validateRequest({ body: intelSearchSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await searchTavily(req.body);
      res.json(ok(result));
    } catch (err) {
      next(new AppError(502, 'TAVILY_ERROR', (err as Error).message));
    }
  }
);

// --- AI Content Generation (Agent Builder Layer via SNS Workbench, RBAC: operator+) ---
router.post(
  '/campaigns/extract-whitepaper',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  uploadWhitepaper.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const file = req.file;
      if (!file) {
        throw new AppError(400, 'BAD_REQUEST', 'Please upload a PDF, DOCX, or TXT whitepaper.');
      }

      const name = (file.originalname || '').toLowerCase();
      let rawText = '';

      if (name.endsWith('.pdf') || file.mimetype === 'application/pdf') {
        try {
          const parsed =
            typeof pdfParse === 'function'
              ? await (pdfParse as unknown as (buf: Buffer) => Promise<{ text?: string }>)(file.buffer)
              : await new (pdfParse as unknown as { PDFParse: new (opts: { data: Buffer }) => { getText: () => Promise<{ text?: string }> } }).PDFParse({ data: file.buffer }).getText();
          rawText = parsed?.text || '';
        } catch (pdfErr) {
          throw new AppError(
            400,
            'PDF_PARSE_ERROR',
            `Could not read PDF file: ${(pdfErr as Error).message || 'Invalid or encrypted PDF.'}`
          );
        }
      } else if (
        name.endsWith('.docx') ||
        file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ) {
        const result = await mammoth.extractRawText({ buffer: file.buffer });
        rawText = result.value || '';
      } else if (name.endsWith('.txt') || name.endsWith('.md') || file.mimetype.startsWith('text/')) {
        rawText = file.buffer.toString('utf8');
      } else {
        throw new AppError(400, 'UNSUPPORTED_FILE', 'Supported formats: PDF, DOCX, TXT, or MD.');
      }

      const cleaned = rawText
        .replace(/--\s*\d+\s+of\s+\d+\s*--/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cleaned) {
        throw new AppError(400, 'EMPTY_DOCUMENT', 'Could not extract readable text from this file.');
      }

      const maxChars = 20000;
      const brief = cleaned.length > maxChars ? `${cleaned.slice(0, maxChars)}...` : cleaned;
      res.json(
        ok({
          filename: file.originalname,
          characters: cleaned.length,
          brief,
        })
      );
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/campaigns/generate',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  validateRequest({ body: generateCampaignSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const generated = sanitizeGeneratedCopy(await generateViaWorkbench(req.body));
      res.json(ok(generated));
    } catch (err) {
      next(new AppError(502, 'WORKBENCH_ERROR', (err as Error).message));
    }
  }
);

// --- Brevo Templates (Integration Layer, RBAC: viewer+) ---
router.get(
  '/brevo/templates',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const templates = await listBrevoTemplates();
      res.json(ok({ templates }));
    } catch (err) {
      next(new AppError(502, 'BREVO_ERROR', (err as Error).message));
    }
  }
);

// --- Durable Queue Dispatch (Orchestration Layer, RBAC: admin/operator) ---
router.post(
  '/campaigns/dispatch',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  validateRequest({ body: dispatchCampaignSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }

      const {
        campaignType,
        brief,
        recipients,
        templateId,
        subject,
        headline,
        hero_body_1,
        hero_body_2,
        pillars,
        htmlEmail,
        generatedContent,
        greeting,
        ctaText,
        ctaUrl,
        images,
        runAt,
        scheduledTimezone,
      } = req.body;

      let targetRunAt = new Date();
      let isScheduled = false;
      if (runAt) {
        const parsed = new Date(runAt);
        if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
          throw new AppError(400, 'INVALID_SCHEDULE', 'Schedule date and time must be in the future.');
        }
        targetRunAt = parsed;
        isScheduled = true;
      }

      const seenEmails = new Set<string>();
      const uniqueRecipients = recipients.filter((r: any) => {
        const em = String(r.email || '').toLowerCase().trim();
        if (!em || seenEmails.has(em)) return false;
        seenEmails.add(em);
        return true;
      });

      const createdJobs = [];
      for (const r of uniqueRecipients) {
        const email = r.email.toLowerCase().trim();
        const jobId = `sns-job-${crypto.randomUUID().slice(0, 8)}`;
        const useHtmlEmail = Boolean(htmlEmail && htmlEmail.trim().length > 0);
        const personalizedHtml = useHtmlEmail
          ? htmlEmail
              .replace(/\{\{RECIPIENT_NAME\}\}/g, r.name || 'there')
              .replace(/\{\{UNSUBSCRIBE_EMAIL\}\}/g, encodeURIComponent(email))
          : undefined;
        const job = await CampaignJob.create({
          jobId,
          campaignType,
          brief,
          recipientEmail: email,
          recipientName: r.name,
          company: r.company,
          templateId: useHtmlEmail ? undefined : templateId,
          params: {
            RECIPIENT_NAME: r.name,
            COMPANY: r.company,
            brief,
            HEADLINE: headline,
            HERO_BODY_1: hero_body_1,
            HERO_BODY_2: hero_body_2,
            PILLARS: pillars,
            PILLAR_1: pillars[0] || '',
            PILLAR_2: pillars[1] || '',
            PILLAR_3: pillars[2] || '',
            generatedContent: generatedContent || undefined,
            greeting: greeting || '',
            ctaText: ctaText || '',
            ctaUrl: ctaUrl || '',
            images: Array.isArray(images) ? images : undefined,
          },
          subject,
          htmlEmail: personalizedHtml,
          status: isScheduled ? 'SCHEDULED' : 'QUEUED',
          scheduledTimezone: scheduledTimezone || 'UTC',
          runAt: targetRunAt,
        });
        createdJobs.push(job);
      }

      if (!isScheduled) {
        void processCampaignQueueOnce();
      }

      res.status(202).json(
        ok({
          queuedCount: createdJobs.length,
          jobs: createdJobs,
        })
      );
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/campaigns/drafts',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const {
        campaignType = 'newsletter',
        brief = '',
        recipientEmail = '',
        recipientName = '',
        company = '',
        subject = 'Untitled Campaign',
        headline = '',
        hero_body_1 = '',
        hero_body_2 = '',
        pillars = [],
        generatedContent,
        greeting = '',
        ctaText = '',
        ctaUrl = '',
        images,
        htmlEmail = '',
        status = 'DRAFT',
      } = req.body || {};

      const resolvedContent =
        generatedContent && typeof generatedContent === 'object'
          ? (generatedContent as Record<string, any>)
          : undefined;
      const resolvedHeadline = headline || resolvedContent?.headline || '';
      const resolvedHero1 = hero_body_1 || resolvedContent?.hero_body_1 || '';
      const resolvedHero2 = hero_body_2 || resolvedContent?.hero_body_2 || '';
      const resolvedPillars = Array.isArray(pillars) && pillars.length > 0
        ? pillars
        : Array.isArray(resolvedContent?.pillars)
          ? resolvedContent.pillars
          : [];

      const allowedStatus = status === 'PENDING_APPROVAL' ? 'PENDING_APPROVAL' : 'DRAFT';
      const jobId = `sns-draft-${crypto.randomUUID().slice(0, 8)}`;
      const draft = await CampaignJob.create({
        jobId,
        campaignType: campaignType === 'occasion' ? 'occasion' : 'newsletter',
        brief,
        recipientEmail: (recipientEmail || req.user?.email || 'draft@snssquare.com').toLowerCase().trim(),
        recipientName: recipientName || req.user?.name || 'Draft',
        company,
        params: {
          RECIPIENT_NAME: recipientName,
          COMPANY: company,
          brief,
          HEADLINE: resolvedHeadline,
          HERO_BODY_1: resolvedHero1,
          HERO_BODY_2: resolvedHero2,
          PILLARS: resolvedPillars,
          generatedContent: resolvedContent || {
            header_title: '',
            header_subtitle: '',
            subject,
            headline: resolvedHeadline,
            hero_body_1: resolvedHero1,
            hero_body_2: resolvedHero2,
            pillars: resolvedPillars,
            content_source: 'draft',
          },
          greeting,
          ctaText,
          ctaUrl,
          images: Array.isArray(images) ? images : undefined,
        },
        subject,
        htmlEmail,
        status: allowedStatus,
        runAt: new Date(),
      });
      res.status(201).json(ok({ draft }));
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/campaigns/:id/duplicate',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const source = await CampaignJob.findOne(campaignJobLookupFilter(req.params.id)).lean();
      if (!source) throw new AppError(404, 'NOT_FOUND', 'Campaign not found.');
      const copy = await CampaignJob.create({
        jobId: `sns-draft-${crypto.randomUUID().slice(0, 8)}`,
        campaignType: source.campaignType,
        brief: source.brief,
        recipientEmail: source.recipientEmail,
        recipientName: source.recipientName,
        company: source.company,
        templateId: source.templateId,
        params: source.params,
        subject: `${source.subject} (Copy)`,
        htmlEmail: source.htmlEmail,
        status: 'DRAFT',
        runAt: new Date(),
      });
      res.status(201).json(ok({ draft: copy }));
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/campaigns/:id/archive',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const updated = await CampaignJob.findOneAndUpdate(
        campaignJobLookupFilter(req.params.id),
        { $set: { status: 'ARCHIVED' } },
        { new: true }
      );
      if (!updated) throw new AppError(404, 'NOT_FOUND', 'Campaign not found.');
      res.json(ok({ job: updated }));
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/campaigns/queue',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        res.json(ok({ jobs: [] }));
        return;
      }
      const jobs = await CampaignJob.find().sort({ createdAt: -1 }).limit(100).lean();
      res.json(ok({ jobs }));
    } catch (err) {
      next(err);
    }
  }
);

// --- Unsubscribe / Suppression (Public HMAC-verified endpoint) ---
router.get(
  '/unsubscribe',
  validateRequest({ query: unsubscribeQuerySchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const email = String(req.query.email).toLowerCase().trim();
      const token = typeof req.query.token === 'string' ? req.query.token.trim() : '';

      if (token && !verifyUnsubscribeToken(email, token)) {
        throw new AppError(400, 'INVALID_UNSUBSCRIBE_TOKEN', 'Invalid or expired unsubscribe link.');
      }

      if (isDatabaseConnected()) {
        await Suppression.findOneAndUpdate(
          { email },
          {
            email,
            status: 'OPTED_OUT',
            reason: 'One-click unsubscribe',
            source: 'email_footer_link',
          },
          { upsert: true }
        );
        await Contact.updateMany({ email }, { $set: { optIn: false, suppressed: true } });
      }

      res.send(`
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 60px auto; padding: 32px; border: 1px solid #e2e8f0; border-radius: 12px; text-align: center; background: #ffffff;">
          <h2 style="color: #0f172a; margin-top: 0;">You have been unsubscribed</h2>
          <p style="color: #475569; margin-bottom: 20px;"><strong>${email}</strong> has been removed from SNS Square Executive Briefings.</p>
          <form method="GET" action="/api/v1/subscribe" style="display: flex; flex-direction: column; gap: 10px; text-align: left;">
            <label style="font-size: 12px; font-weight: 600; color: #334155;">Email Address</label>
            <input type="email" name="email" required value="${email}" style="padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;" />
            <button type="submit" style="padding: 10px 18px; background: #0c4ae2; color: #ffffff; border: none; border-radius: 8px; font-weight: 600; font-size: 14px; cursor: pointer;">Subscribe Again</button>
          </form>
        </div>
      `);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/subscribe',
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const email = String(req.query.email || '').toLowerCase().trim();
      if (!email || !email.includes('@')) {
        throw new AppError(400, 'INVALID_EMAIL', 'Valid email is required.');
      }
      if (isDatabaseConnected()) {
        await Suppression.deleteOne({ email });
        await Contact.updateMany({ email }, { $set: { optIn: true, suppressed: false } });
      }
      res.send(`
        <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 60px auto; padding: 32px; border: 1px solid #e2e8f0; border-radius: 12px; text-align: center; background: #ffffff;">
          <h2 style="color: #059669; margin-top: 0;">You are subscribed!</h2>
          <p style="color: #475569; margin-bottom: 20px;"><strong>${email}</strong> is now subscribed to SNS Square Executive Briefings.</p>
          <form method="GET" action="/api/v1/unsubscribe" style="display: flex; flex-direction: column; gap: 10px; text-align: left;">
            <label style="font-size: 12px; font-weight: 600; color: #334155;">Email Address</label>
            <input type="email" name="email" required value="${email}" style="padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;" />
            <button type="submit" style="padding: 10px 18px; background: #475569; color: #ffffff; border: none; border-radius: 8px; font-weight: 600; font-size: 14px; cursor: pointer;">Unsubscribe</button>
          </form>
        </div>
      `);
    } catch (err) {
      next(err);
    }
  }
);

// --- Festivals (Location-Based Festival Intelligence) ---
router.get(
  '/festivals/countries',
  authenticate,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      res.json(ok({ countries: getSupportedFestivalCountries() }));
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/festivals',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        res.json(ok({ festivals: [] }));
        return;
      }
      const country = typeof req.query.country === 'string' ? req.query.country : undefined;
      const approved =
        typeof req.query.approved === 'string' ? req.query.approved === 'true' : undefined;
      const festivals = await listFestivals({ country, approved });
      res.json(ok({ festivals }));
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/festivals/library',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const countryParam = req.query.country;
      if (countryParam !== undefined && typeof countryParam !== 'string') {
        throw new AppError(400, 'VALIDATION_ERROR', 'Country must be a country code or ALL.');
      }
      const country = (countryParam || 'IN').trim().toUpperCase();
      const yearParam = req.query.year;
      const year =
        yearParam === undefined
          ? new Date().getFullYear()
          : typeof yearParam === 'string'
            ? Number(yearParam)
            : Number.NaN;
      if (!Number.isInteger(year) || year < 1900 || year > 2100) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Year must be an integer between 1900 and 2100.');
      }
      const supportedCodes = new Set(getSupportedFestivalCountries().map(({ code }) => code));
      if (country !== 'ALL' && country !== 'HINDU_FESTIVALS' && !supportedCodes.has(country)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Country code is not supported by the festival calendar.');
      }
      const festivals =
        country === 'ALL'
          ? getLibraryFestivalsForAllCountries(year)
          : getLibraryFestivals(country, year);
      res.json(ok({ festivals }));
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/festivals/upcoming',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        res.json(ok({ festivals: [] }));
        return;
      }
      const days = Number(req.query.days || 45);
      const festivals = await getUpcomingFestivalsWithCounts(days);
      res.json(ok({ festivals }));
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/festivals',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  validateRequest({ body: festivalSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const festival = await Festival.create({
        ...req.body,
        startDate: new Date(req.body.startDate),
        endDate: new Date(req.body.endDate),
      });
      res.status(201).json(ok({ festival }));
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/festivals/sync',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const countryCode = String(req.body?.countryCode || '').trim().toUpperCase();
      const year = Number(req.body?.year || new Date().getFullYear());
      if (!countryCode || countryCode.length < 2 || countryCode.length > 3) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Valid 2-letter ISO countryCode is required (e.g. IN, US, GB).');
      }
      if (!Number.isInteger(year) || year < 2020 || year > 2035) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Valid year between 2020 and 2035 is required.');
      }
      const { syncCountryFestivals } = await import('../services/festivalService');
      const result = await syncCountryFestivals(countryCode, year);
      res.json(ok(result));
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/festivals/:id',
  authenticate,
  requireRole('super_admin', 'admin'),
  validateRequest({ body: festivalSchema.partial() }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const update = { ...req.body } as Record<string, unknown>;
      if (req.body.startDate) update.startDate = new Date(req.body.startDate);
      if (req.body.endDate) update.endDate = new Date(req.body.endDate);
      const festival = await Festival.findByIdAndUpdate(req.params.id, update, { new: true });
      if (!festival) {
        throw new AppError(404, 'NOT_FOUND', 'Festival not found.');
      }
      res.json(ok({ festival }));
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/festivals/:id',
  authenticate,
  requireRole('super_admin', 'admin'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const deleted = await Festival.findByIdAndDelete(req.params.id);
      if (!deleted) {
        throw new AppError(404, 'NOT_FOUND', 'Festival event not found.');
      }
      res.json(ok({ deleted: true, id: req.params.id }));
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/festivals/:id/eligible-contacts',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        res.json(ok({ contacts: [], count: 0 }));
        return;
      }
      const festival = await Festival.findById(req.params.id).lean();
      if (!festival) {
        throw new AppError(404, 'NOT_FOUND', 'Festival not found.');
      }
      const language = typeof req.query.language === 'string' ? req.query.language : undefined;
      const contacts = await getEligibleContactsForFestival(festival as any, { language });
      res.json(ok({ contacts, count: contacts.length }));
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/festivals/:id/generate',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const festival = await Festival.findById(req.params.id).lean();
      if (!festival) {
        throw new AppError(404, 'NOT_FOUND', 'Festival not found.');
      }

      const language = String(req.body?.language || festival.languages?.[0] || 'English');
      const eligibleContacts = await getEligibleContactsForFestival(festival as any, { language });
      if (eligibleContacts.length === 0) {
        res.status(400).json({
          success: false,
          error: {
            code: 'NO_ELIGIBLE_CONTACTS',
            message: 'No eligible contacts found for this festival.',
          },
        });
        return;
      }

      const generated = await generateViaWorkbench({
        campaign_type: 'occasion',
        brief: `${festival.festivalName} (${festival.country}) — ${festival.description || 'Cultural & Executive Greeting'} in ${language}`,
        occasion_name: festival.festivalName,
        location: `${festival.country}${festival.region ? ` (${festival.region})` : ''}`,
      });

      res.json(ok({ festival, generated }));
    } catch (err) {
      next(new AppError(502, 'WORKBENCH_ERROR', (err as Error).message));
    }
  }
);

// --- Campaign Approval, Scheduling & Cancellation ---
router.post(
  '/campaigns/:id/approve',
  authenticate,
  requireRole('admin'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const job = await CampaignJob.findOneAndUpdate(
        campaignJobLookupFilter(req.params.id),
        {
          $set: {
            approvalStatus: 'APPROVED',
            approvedBy: req.user?.email || 'admin',
            approvedAt: new Date(),
            status: 'QUEUED',
          },
        },
        { new: true }
      );
      if (!job) throw new AppError(404, 'NOT_FOUND', 'Campaign job not found.');
      void processCampaignQueueOnce();
      res.json(ok({ job }));
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/campaigns/:id/schedule',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  validateRequest({ body: scheduleCampaignSchema }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const parsedRunAt = new Date(req.body.runAt);
      if (Number.isNaN(parsedRunAt.getTime()) || parsedRunAt.getTime() <= Date.now()) {
        throw new AppError(400, 'INVALID_SCHEDULE', 'Schedule date and time must be in the future.');
      }
      const job = await CampaignJob.findOneAndUpdate(
        { ...campaignJobLookupFilter(req.params.id), status: { $in: ['SCHEDULED', 'QUEUED'] } },
        {
          $set: {
            runAt: parsedRunAt,
            scheduledTimezone: req.body.timezone,
            status: 'SCHEDULED',
          },
        },
        { new: true }
      );
      if (!job) throw new AppError(404, 'NOT_FOUND', 'Scheduled campaign job not found or already processing.');
      res.json(ok({ job }));
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/campaigns/:id/draft',
  authenticate,
  requireRole('super_admin', 'admin'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const deleted = await CampaignJob.findOneAndDelete(campaignDraftDeleteFilter(req.params.id));
      if (!deleted) throw new AppError(404, 'NOT_FOUND', 'Draft campaign not found.');
      res.json(ok({ deleted: true, id: req.params.id }));
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/campaigns/:id',
  authenticate,
  requireRole('super_admin', 'admin'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const deleted = await CampaignJob.findOneAndDelete(campaignJobLookupFilter(String(req.params.id)));
      if (!deleted) {
        throw new AppError(404, 'NOT_FOUND', 'Campaign job not found.');
      }
      res.json(ok({ cancelled: true, id: req.params.id }));
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/campaigns/:id/cancel',
  authenticate,
  requireRole('super_admin', 'admin'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      }
      const job = await CampaignJob.findOneAndUpdate(
        { ...campaignJobLookupFilter(req.params.id), status: { $in: ['DRAFT', 'QUEUED'] } },
        { $set: { status: 'CANCELLED' } },
        { new: true }
      );
      if (!job) throw new AppError(404, 'NOT_FOUND', 'Cancellable campaign job not found.');
      res.json(ok({ job }));
    } catch (err) {
      next(err);
    }
  }
);

// --- Dashboard Overview & Analytics ---
router.get(
  '/dashboard/overview',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const festivalCountriesSupported = getSupportedFestivalCountryCount();
      if (!isDatabaseConnected()) {
        res.json(
          ok({
            kpis: {
              totalClients: 0,
              activeClients: 0,
              emailsSent: 0,
              scheduledCampaigns: 0,
              upcomingFestivals: 0,
              deliveryRate: null,
              openRate: null,
              pendingActions: 0,
            },
            festivalCountriesSupported,
            upcomingFestivals: [],
            recentCampaigns: [],
            recommendations: [],
          })
        );
        return;
      }

      const [
        totalClients,
        activeClients,
        unknownLocationCount,
        emailsSent,
        failedCount,
        scheduledCampaigns,
        pendingApprovalCount,
        upcomingFestivals,
        recentCampaigns,
      ] = await Promise.all([
        Contact.countDocuments(),
        Contact.countDocuments({ optIn: true, suppressed: false }),
        Contact.countDocuments({ $or: [{ country: 'UNKNOWN' }, { country: { $exists: false } }] }),
        CampaignJob.countDocuments({ status: 'ACCEPTED' }),
        CampaignJob.countDocuments({ status: 'FAILED' }),
        CampaignJob.countDocuments({ status: 'QUEUED' }),
        CampaignJob.countDocuments({ approvalStatus: 'PENDING' }),
        getUpcomingFestivalsWithCounts(45),
        CampaignJob.find().sort({ createdAt: -1 }).limit(10).lean(),
      ]);

      const totalAttempted = emailsSent + failedCount;

      const recommendations: Array<{ type: string; title: string; detail: string; actionPage: string }> = [];
      for (const f of upcomingFestivals.slice(0, 3)) {
        if (f.eligibleCount > 0 && f.campaignCount === 0) {
          recommendations.push({
            type: 'FESTIVAL',
            title: `${f.festivalName} (${f.country})`,
            detail: `${f.eligibleCount} eligible client(s) found. No campaign scheduled yet.`,
            actionPage: 'occasion',
          });
        }
      }
      if (unknownLocationCount > 0) {
        recommendations.push({
          type: 'DATA_QUALITY',
          title: 'Incomplete Client Locations',
          detail: `${unknownLocationCount} contact(s) have UNKNOWN location and are excluded from regional festivals.`,
          actionPage: 'audience',
        });
      }
      if (failedCount > 0) {
        recommendations.push({
          type: 'DELIVERY',
          title: 'Failed Deliveries Require Attention',
          detail: `${failedCount} campaign job(s) failed delivery. Review in Campaign Reports.`,
          actionPage: 'campaign-detail',
        });
      }
      if (pendingApprovalCount > 0) {
        recommendations.push({
          type: 'APPROVAL',
          title: 'Campaigns Awaiting Approval',
          detail: `${pendingApprovalCount} draft(s) are waiting for Admin approval.`,
          actionPage: 'campaign-detail',
        });
      }

      const [webhookAgg] = await CampaignJob.aggregate<{
        delivered: number;
        opened: number;
        clicked: number;
      }>([
        {
          $group: {
            _id: null,
            delivered: { $sum: { $cond: [{ $gt: [{ $ifNull: ['$deliveredCount', 0] }, 0] }, 1, 0] } },
            opened: { $sum: { $cond: [{ $gt: [{ $ifNull: ['$openedCount', 0] }, 0] }, 1, 0] } },
            clicked: { $sum: { $cond: [{ $gt: [{ $ifNull: ['$clickedCount', 0] }, 0] }, 1, 0] } },
          },
        },
      ]);

      const deliveredTotal = webhookAgg?.delivered || 0;
      const openedTotal = webhookAgg?.opened || 0;
      const clickedTotal = webhookAgg?.clicked || 0;
      const hasWebhookData = deliveredTotal > 0 || openedTotal > 0 || clickedTotal > 0;
      const deliveryRate =
        deliveredTotal > 0 && totalAttempted > 0
          ? Math.min(100, Math.round((deliveredTotal / totalAttempted) * 1000) / 10)
          : null;

      const openRate =
        hasWebhookData && emailsSent > 0
          ? Math.min(100, Math.round((openedTotal / emailsSent) * 1000) / 10)
          : null;
      const clickRate =
        hasWebhookData && emailsSent > 0
          ? Math.min(100, Math.round((clickedTotal / emailsSent) * 1000) / 10)
          : null;
      const clickToOpenRate =
        hasWebhookData && openedTotal > 0
          ? Math.min(100, Math.round((clickedTotal / openedTotal) * 1000) / 10)
          : null;

      res.json(
        ok({
          kpis: {
            totalClients,
            activeClients,
            emailsSent,
            scheduledCampaigns,
            upcomingFestivals: upcomingFestivals.length,
            deliveryRate,
            openRate,
            clickRate,
            clickToOpenRate,
            pendingActions: failedCount + pendingApprovalCount,
          },
          festivalCountriesSupported,
          upcomingFestivals,
          recentCampaigns,
          recommendations,
        })
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/dashboard/analytics',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) {
        res.json(ok({ rangeDays: 30, series: [], totals: { accepted: 0, failed: 0, queued: 0 } }));
        return;
      }

      const days = Math.min(365, Math.max(1, Number(req.query.days || 30)));
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

      const jobs = await CampaignJob.find({ createdAt: { $gte: since } })
        .select('status createdAt campaignType')
        .lean();

      const byDay = new Map<string, { date: string; accepted: number; failed: number; queued: number }>();
      let accepted = 0;
      let failed = 0;
      let queued = 0;

      for (const j of jobs) {
        const day = new Date(j.createdAt).toISOString().slice(0, 10);
        const entry = byDay.get(day) || { date: day, accepted: 0, failed: 0, queued: 0 };
        if (j.status === 'ACCEPTED') {
          entry.accepted++;
          accepted++;
        } else if (j.status === 'FAILED') {
          entry.failed++;
          failed++;
        } else if (j.status === 'QUEUED') {
          entry.queued++;
          queued++;
        }
        byDay.set(day, entry);
      }

      res.json(
        ok({
          rangeDays: days,
          series: Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date)),
          totals: { accepted, failed, queued },
        })
      );
    } catch (err) {
      next(err);
    }
  }
);

router.post('/webhooks/brevo', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!isDatabaseConnected()) {
      res.status(200).json(ok({ received: true, skipped: 'db_disconnected' }));
      return;
    }

    const events = Array.isArray(req.body) ? req.body : [req.body];
    let updated = 0;

    for (const evt of events) {
      if (!evt || typeof evt !== 'object') continue;
      const eventName = String(evt.event || '').toLowerCase();
      if (!eventName) continue;

      const rawMsgId = evt['message-id'] || evt.messageId || '';
      const cleanMsgId = String(rawMsgId).replace(/^<|>$/g, '').trim();
      const email = evt.email ? String(evt.email).toLowerCase().trim() : '';

      if ((eventName === 'unsubscribed' || eventName === 'unsubscribe') && email) {
        await Suppression.findOneAndUpdate(
          { email },
          { $set: { email, reason: 'Brevo unsubscribe', source: 'brevo_webhook' } },
          { upsert: true }
        );
        updated += 1;
        continue;
      }

      const inc: Record<string, number> = {};
      if (eventName === 'delivered') {
        inc.deliveredCount = 1;
      } else if (eventName === 'opened' || eventName === 'unique_opened' || eventName === 'first_opening') {
        inc.openedCount = 1;
      } else if (eventName === 'click' || eventName === 'unique_clicked') {
        inc.clickedCount = 1;
      } else {
        continue;
      }

      const eventEntry = {
        type: eventName,
        ...(evt.link || evt.url ? { link: String(evt.link || evt.url) } : {}),
        timestamp: evt.date ? new Date(evt.date) : new Date(),
      };

      let job = null;
      if (cleanMsgId) {
        job = await CampaignJob.findOneAndUpdate(
          { providerMessageId: { $in: [cleanMsgId, `<${cleanMsgId}>`] } },
          { $inc: inc, $set: { lastWebhookEvent: eventName }, $push: { events: eventEntry } },
          { new: true }
        );
      }

      if (!job && email) {
        job = await CampaignJob.findOneAndUpdate(
          { recipientEmail: email, status: { $in: ['ACCEPTED', 'SENT'] } },
          { $inc: inc, $set: { lastWebhookEvent: eventName }, $push: { events: eventEntry } },
          { sort: { updatedAt: -1 }, new: true }
        );
      }

      if (job) updated++;
    }

    res.status(200).json(ok({ received: true, updated }));
  } catch (err) {
    next(err);
  }
});

function replaceRecipientNameWithPlaceholder(value: string, recipientName: string): string {
  const cleanName = recipientName.trim();
  if (!value || !cleanName || /^draft$/i.test(cleanName)) return value;
  const escaped = cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return value.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), '{{name}}');
}

router.get(
  '/template-folders',
  authenticate,
  async (_req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      const [folders, counts] = await Promise.all([
        TemplateFolder.find().sort({ name: 1 }).lean(),
        SavedTemplate.aggregate([{ $group: { _id: '$folderId', count: { $sum: 1 } } }]),
      ]);
      const countMap = new Map<string, number>(counts.map((c: any) => [String(c._id), Number(c.count || 0)]));
      const enriched = folders.map((f: any) => ({
        ...f,
        templateCount: countMap.get(String(f._id)) || 0,
      }));
      res.json(ok({ folders: enriched }));
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/template-folders',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      const name = String(req.body?.name || '').trim();
      if (!name) throw new AppError(400, 'VALIDATION_ERROR', 'Folder name is required.');
      const normalizedName = name.toLowerCase();
      const existing = await TemplateFolder.findOne({ normalizedName });
      if (existing) throw new AppError(409, 'DUPLICATE_FOLDER', 'A folder with this name already exists.');
      const folder = await TemplateFolder.create({
        name,
        normalizedName,
        createdBy: (req as any).user?.email || '',
      });
      res.status(201).json(ok({ folder: { ...folder.toObject(), templateCount: 0 } }));
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/template-folders/:id',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      const name = String(req.body?.name || '').trim();
      if (!name) throw new AppError(400, 'VALIDATION_ERROR', 'Folder name is required.');
      const normalizedName = name.toLowerCase();
      const existing = await TemplateFolder.findOne({ normalizedName, _id: { $ne: req.params.id } });
      if (existing) throw new AppError(409, 'DUPLICATE_FOLDER', 'A folder with this name already exists.');
      const folder = await TemplateFolder.findByIdAndUpdate(
        req.params.id,
        { name, normalizedName },
        { new: true }
      );
      if (!folder) throw new AppError(404, 'NOT_FOUND', 'Folder not found.');
      const templateCount = await SavedTemplate.countDocuments({ folderId: folder._id });
      res.json(ok({ folder: { ...folder.toObject(), templateCount } }));
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/template-folders/:id',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      const count = await SavedTemplate.countDocuments({ folderId: req.params.id });
      if (count > 0) {
        throw new AppError(400, 'FOLDER_NOT_EMPTY', 'Cannot delete a folder that still has templates. Move or delete its templates first.');
      }
      const deleted = await TemplateFolder.findByIdAndDelete(req.params.id);
      if (!deleted) throw new AppError(404, 'NOT_FOUND', 'Folder not found.');
      res.json(ok({ deleted: true, id: req.params.id }));
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  '/saved-templates',
  authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      const filter: Record<string, unknown> = {};
      if (req.query.folderId) filter.folderId = String(req.query.folderId);
      if (req.query.type && ['newsletter', 'occasion'].includes(String(req.query.type))) {
        filter.campaignType = String(req.query.type);
      }
      if (req.query.search) {
        const q = String(req.query.search).trim();
        if (q) filter.name = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
      }
      const templates = await SavedTemplate.find(filter).sort({ createdAt: -1 }).lean();
      res.json(ok({ templates }));
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/saved-templates',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      const {
        name,
        folderId,
        campaignType,
        subject,
        headline,
        hero_body_1,
        hero_body_2,
        pillars,
        generatedContent,
        greeting,
        ctaText,
        ctaUrl,
        images,
        htmlEmail,
        brief,
        sourceJobId,
        sourceStatus,
        recipientName,
      } = req.body || {};
      if (!String(name || '').trim()) throw new AppError(400, 'VALIDATION_ERROR', 'Template name is required.');
      if (!folderId) throw new AppError(400, 'VALIDATION_ERROR', 'Folder is required.');
      const folder = await TemplateFolder.findById(folderId);
      if (!folder) throw new AppError(404, 'NOT_FOUND', 'Selected folder not found.');

      const sourceJob = sourceJobId
        ? await CampaignJob.findOne({ $or: [{ jobId: String(sourceJobId) }, ...(mongoose.isValidObjectId(String(sourceJobId)) ? [{ _id: String(sourceJobId) }] : [])] }).lean()
        : null;

      const sourceParams = ((sourceJob as any)?.params || {}) as Record<string, any>;
      const rName = String(recipientName || (sourceJob as any)?.recipientName || '');
      const cleanStr = (s: unknown) => replaceRecipientNameWithPlaceholder(String(s || ''), rName);
      const rawGen = generatedContent || (sourceJob as any)?.generatedContent || sourceParams.generatedContent;
      const cleanGen = rawGen && typeof rawGen === 'object'
        ? {
            ...rawGen,
            subject: cleanStr(rawGen.subject),
            headline: cleanStr(rawGen.headline),
            hero_body_1: cleanStr(rawGen.hero_body_1),
            hero_body_2: cleanStr(rawGen.hero_body_2),
          }
        : undefined;

      const template = await SavedTemplate.create({
        name: String(name).trim(),
        folderId: folder._id,
        campaignType: (campaignType || (sourceJob as any)?.campaignType) === 'occasion' ? 'occasion' : 'newsletter',
        subject: cleanStr(subject || (sourceJob as any)?.subject),
        headline: cleanStr(headline || (sourceJob as any)?.headline || rawGen?.headline),
        hero_body_1: cleanStr(hero_body_1 || (sourceJob as any)?.hero_body_1 || rawGen?.hero_body_1),
        hero_body_2: cleanStr(hero_body_2 || (sourceJob as any)?.hero_body_2 || rawGen?.hero_body_2),
        pillars: Array.isArray(pillars) && pillars.length ? pillars : ((sourceJob as any)?.pillars || rawGen?.pillars || []),
        generatedContent: cleanGen,
        greeting: cleanStr(greeting || (sourceJob as any)?.greeting),
        ctaText: String(ctaText || (sourceJob as any)?.ctaText || ''),
        ctaUrl: String(ctaUrl || (sourceJob as any)?.ctaUrl || ''),
        images: Array.isArray(images) && images.length ? images : ((sourceJob as any)?.images || []),
        htmlEmail: cleanStr(htmlEmail || (sourceJob as any)?.htmlEmail),
        brief: String(brief || (sourceJob as any)?.brief || ''),
        sourceJobId: String(sourceJobId || ''),
        sourceStatus: String(sourceStatus || '').toUpperCase() === 'SENT' ? 'SENT' : 'DRAFT',
        createdBy: (req as any).user?.email || '',
      });
      res.status(201).json(ok({ template }));
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  '/saved-templates/:id',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      const update: Record<string, unknown> = {};
      if (req.body?.name !== undefined) {
        const trimmed = String(req.body.name).trim();
        if (!trimmed) throw new AppError(400, 'VALIDATION_ERROR', 'Template name is required.');
        update.name = trimmed;
      }
      if (req.body?.folderId !== undefined) {
        const folder = await TemplateFolder.findById(req.body.folderId);
        if (!folder) throw new AppError(404, 'NOT_FOUND', 'Target folder not found.');
        update.folderId = folder._id;
      }
      const template = await SavedTemplate.findByIdAndUpdate(req.params.id, update, { new: true });
      if (!template) throw new AppError(404, 'NOT_FOUND', 'Template not found.');
      res.json(ok({ template }));
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  '/saved-templates/:id',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      const deleted = await SavedTemplate.findByIdAndDelete(req.params.id);
      if (!deleted) throw new AppError(404, 'NOT_FOUND', 'Template not found.');
      res.json(ok({ deleted: true, id: req.params.id }));
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/saved-templates/:id/use',
  authenticate,
  requireRole('super_admin', 'admin', 'user'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!isDatabaseConnected()) throw new AppError(503, 'DB_UNAVAILABLE', 'MongoDB is not connected.');
      const tpl = await SavedTemplate.findById(req.params.id).lean();
      if (!tpl) throw new AppError(404, 'NOT_FOUND', 'Template not found.');
      const fallbackJob = (!(tpl as any).htmlEmail && !(tpl as any).hero_body_1 && (tpl as any).sourceJobId)
        ? await CampaignJob.findOne({ $or: [{ jobId: String((tpl as any).sourceJobId) }, ...(mongoose.isValidObjectId(String((tpl as any).sourceJobId)) ? [{ _id: String((tpl as any).sourceJobId) }] : [])] }).lean()
        : null;
      const jobId = `sns-draft-${crypto.randomUUID().slice(0, 8)}`;
      const fbParams = ((fallbackJob as any)?.params || {}) as Record<string, any>;
      const resolvedGen = (tpl as any).generatedContent || (fallbackJob as any)?.generatedContent || fbParams.generatedContent || {
        subject: (tpl as any).subject || (tpl as any).name || '',
        headline: (tpl as any).headline || fbParams.headline || (tpl as any).subject || (tpl as any).name || '',
        hero_body_1: (tpl as any).hero_body_1 || fbParams.hero_body_1 || '',
        hero_body_2: (tpl as any).hero_body_2 || fbParams.hero_body_2 || '',
        pillars: ((tpl as any).pillars?.length ? (tpl as any).pillars : fbParams.pillars) || [],
      };
      const draft = await CampaignJob.create({
        jobId,
        campaignType: (tpl as any).campaignType || (fallbackJob as any)?.campaignType || 'newsletter',
        recipientEmail: 'draft@snssquare.local',
        recipientName: 'Draft',
        subject: (tpl as any).subject || (fallbackJob as any)?.subject || (tpl as any).name,
        headline: (tpl as any).headline || fbParams.headline || (fallbackJob as any)?.headline || '',
        hero_body_1: (tpl as any).hero_body_1 || fbParams.hero_body_1 || (fallbackJob as any)?.hero_body_1 || '',
        hero_body_2: (tpl as any).hero_body_2 || fbParams.hero_body_2 || (fallbackJob as any)?.hero_body_2 || '',
        pillars: ((tpl as any).pillars?.length ? (tpl as any).pillars : (fbParams.pillars || (fallbackJob as any)?.pillars)) || [],
        generatedContent: resolvedGen,
        params: {
          ...fbParams,
          generatedContent: resolvedGen,
          subject: (tpl as any).subject || (fallbackJob as any)?.subject || (tpl as any).name,
          headline: (tpl as any).headline || fbParams.headline || '',
          hero_body_1: (tpl as any).hero_body_1 || fbParams.hero_body_1 || '',
          hero_body_2: (tpl as any).hero_body_2 || fbParams.hero_body_2 || '',
          pillars: ((tpl as any).pillars?.length ? (tpl as any).pillars : fbParams.pillars) || [],
          greeting: (tpl as any).greeting || fbParams.greeting || '',
          ctaText: (tpl as any).ctaText || fbParams.ctaText || '',
          ctaUrl: (tpl as any).ctaUrl || fbParams.ctaUrl || '',
          images: ((tpl as any).images?.length ? (tpl as any).images : fbParams.images) || [],
        },
        greeting: (tpl as any).greeting || fbParams.greeting || (fallbackJob as any)?.greeting || '',
        ctaText: (tpl as any).ctaText || fbParams.ctaText || (fallbackJob as any)?.ctaText || '',
        ctaUrl: (tpl as any).ctaUrl || fbParams.ctaUrl || (fallbackJob as any)?.ctaUrl || '',
        images: ((tpl as any).images?.length ? (tpl as any).images : (fbParams.images || (fallbackJob as any)?.images)) || [],
        htmlEmail: (tpl as any).htmlEmail || (fallbackJob as any)?.htmlEmail || '',
        brief: (tpl as any).brief || (fallbackJob as any)?.brief || '',
        status: 'DRAFT',
        createdBy: (req as any).user?.email || '',
      });
      res.status(201).json(ok({ job: draft }));
    } catch (err) {
      next(err);
    }
  }
);

export default router;
