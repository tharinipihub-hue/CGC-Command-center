import { NextFunction, Request, Response } from 'express';
import { isDatabaseReady } from '../config/database';
import { normalizeAndValidateDomain } from '../utils/domainValidator';
import { MAX_COMPETITOR_LIMIT, MIN_COMPETITOR_LIMIT } from '../../features/competitor-intelligence/constants/analysis';
import { SelectedCompetitorEntry } from '../../features/competitor-intelligence/models/Analysis';
import { HttpError } from './errorHandler';
import { z } from 'zod';
import { analysisIdSchema, analysisListQuerySchema } from '../../features/competitor-intelligence/schemas/analysisSchemas';
import { createUserSchema, loginSchema, passwordChangeSchema, passwordResetSchema, updateUserSchema } from '../../features/authentication/schemas/authSchemas';
import { workbenchCallbackSchema } from '../../features/competitor-intelligence/integrations/snsWorkbenchService';

function validateBody(schema: z.ZodTypeAny, message: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { next(new HttpError(400, message, parsed.error.issues[0]?.path.join('.'))); return; }
    req.body = parsed.data;
    next();
  };
}

export const validateLogin = validateBody(loginSchema, 'Enter a valid email and password.');
export const validateCreateUser = validateBody(createUserSchema, 'Provide a valid email, display name, password (12+ characters with a letter and number), and role.');
export const validateUpdateUser = validateBody(updateUserSchema, 'Provide a valid display name or role.');
export const validatePasswordChange = validateBody(passwordChangeSchema, 'Provide your current password and a valid new password.');
export const validatePasswordReset = validateBody(passwordResetSchema, 'Provide a valid new password (12+ characters with a letter and number).');

export function validateAnalysisId(req: Request, _res: Response, next: NextFunction): void {
  const parsed = analysisIdSchema.safeParse(req.params.id);
  if (!parsed.success) { next(new HttpError(400, 'Provide a valid analysis ID.', 'id')); return; }
  next();
}

export function validateUserId(req: Request, _res: Response, next: NextFunction): void {
  const parsed = z.string().regex(/^[a-f\d]{24}$/i).safeParse(req.params.id);
  if (!parsed.success) { next(new HttpError(400, 'Provide a valid user ID.', 'id')); return; }
  next();
}

export function validateAnalysisQuery(_req: Request, res: Response, next: NextFunction): void {
  const parsed = analysisListQuerySchema.safeParse(_req.query);
  if (!parsed.success) { next(new HttpError(400, 'Analysis list query is invalid.', parsed.error.issues[0]?.path.join('.'))); return; }
  res.locals.validatedAnalysisQuery = parsed.data;
  next();
}

export const validateWorkbenchCallback = validateBody(workbenchCallbackSchema, 'SNS Workbench callback does not match the supported response format.');

export function validateIdempotencyKey(req: Request, res: Response, next: NextFunction): void {
  const value = req.header('idempotency-key');
  if (value === undefined) { next(); return; }
  const parsed = z.string().min(8).max(128).regex(/^[a-zA-Z0-9._:-]+$/).safeParse(value);
  if (!parsed.success) { next(new HttpError(400, 'Idempotency-Key must be 8–128 letters, numbers, or . _ : - characters.', 'Idempotency-Key')); return; }
  res.locals.idempotencyKey = parsed.data;
  next();
}

const LANGUAGE_NAME_MAP: Record<string, string> = {
  en: 'English',
  es: 'Spanish',
  fr: 'French',
  de: 'German',
  it: 'Italian',
  pt: 'Portuguese',
  nl: 'Dutch',
  ja: 'Japanese',
  hi: 'Hindi',
};

export interface ValidatedCreateAnalysisBody {
  companyName: string | null;
  domain: string | null;
  linkedinCompanyUrl: string | null;
  industry: string | null;
  companyDescription: string | null;
  productsAndServices: string | null;
  targetMarket: string | null;
  targetAudience: string | null;
  selectedCompetitors: SelectedCompetitorEntry[];
  location: string | null;
  locationCode: number | null;
  languageCode: string;
  languageName: string;
  competitorLimit: number;
  keywordLimit: number;
}

function optionalText(value: unknown, field: string, maxLength: number): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || value.trim().length > maxLength) {
    throw new HttpError(400, `${field} must be text with at most ${maxLength} characters.`, field);
  }
  return value.trim() || null;
}

function linkedinUrl(value: unknown, field: string): string | null {
  const text = optionalText(value, field, 500);
  if (!text) return null;
  try {
    const url = new URL(text);
    const host = url.hostname.toLowerCase();
    if (!['http:', 'https:'].includes(url.protocol) || (host !== 'linkedin.com' && !host.endsWith('.linkedin.com')) || !url.pathname.startsWith('/company/')) {
      throw new Error('invalid');
    }
    return url.toString();
  } catch {
    throw new HttpError(400, `${field} must be a valid LinkedIn company URL.`, field);
  }
}

export function requireDatabase(
  _req: Request,
  _res: Response,
  next: NextFunction,
): void {
  if (!isDatabaseReady()) {
    next(
      new HttpError(
        503,
        'MongoDB is not connected. Configure MONGODB_URI and ensure MongoDB is running.',
      ),
    );
    return;
  }
  next();
}

export function validateCreateAnalysis(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const body = (req.body || {}) as Record<string, unknown>;

  const rawDomain =
    typeof body.domain === 'string'
      ? body.domain
      : typeof body.targetDomain === 'string'
        ? body.targetDomain
        : '';

  const normalizedDomain = rawDomain ? normalizeAndValidateDomain(rawDomain) : null;
  if (rawDomain && !normalizedDomain) { next(new HttpError(400, 'Please provide a valid target domain (for example, example.com).', 'domain')); return; }

  const rawCompany =
    typeof body.company_name === 'string'
      ? body.company_name
      : typeof body.companyName === 'string'
        ? body.companyName
        : '';
  const companyName = rawCompany.trim() || null;

  if (!normalizedDomain && !companyName) {
    next(new HttpError(400, 'Provide a company name or a valid target domain.', 'company_name'));
    return;
  }

  if (companyName && companyName.length > 160) {
    next(new HttpError(400, 'Company name must be 160 characters or fewer.', 'company_name'));
    return;
  }

  let industry: string | null;
  let linkedinCompanyUrl: string | null;
  let companyDescription: string | null;
  let productsAndServices: string | null;
  let targetMarket: string | null;
  let targetAudience: string | null;
  let selectedCompetitors: SelectedCompetitorEntry[];
  try {
    industry = optionalText(body.industry, 'industry', 160);
    linkedinCompanyUrl = linkedinUrl(body.linkedin_company_url ?? body.linkedinCompanyUrl, 'linkedin_company_url');
    companyDescription = optionalText(body.company_description ?? body.companyDescription, 'company_description', 2000);
    productsAndServices = optionalText(body.products_and_services ?? body.productsAndServices, 'products_and_services', 2000);
    targetMarket = optionalText(body.target_market ?? body.targetMarket, 'target_market', 300);
    targetAudience = optionalText(body.target_audience ?? body.targetAudience, 'target_audience', 1000);

    const rawCompetitors = body.competitors;
    selectedCompetitors = [];
    if (rawCompetitors !== undefined) {
      if (!Array.isArray(rawCompetitors) || rawCompetitors.length > MAX_COMPETITOR_LIMIT) {
        throw new HttpError(400, `Provide no more than ${MAX_COMPETITOR_LIMIT} competitors, or leave this list empty for automatic discovery.`, 'competitors');
      }
      const domains = new Set<string>(normalizedDomain ? [normalizedDomain] : []);
      selectedCompetitors = rawCompetitors.map((candidate, index) => {
        const entry = candidate && typeof candidate === 'object' ? candidate as Record<string, unknown> : {};
        const prefix = `competitors.${index}`;
        const nameValue = entry.company_name ?? entry.companyName;
        const name = typeof nameValue === 'string' ? nameValue.trim() : '';
        if (!name || name.length > 160) throw new HttpError(400, `${prefix}.company_name is required and must be 160 characters or fewer.`, `${prefix}.company_name`);
        const rawCompetitorDomain = entry.domain ?? entry.website_url ?? entry.websiteUrl;
        const competitorDomain = typeof rawCompetitorDomain === 'string' ? normalizeAndValidateDomain(rawCompetitorDomain) : null;
        if (!competitorDomain) throw new HttpError(400, `${prefix}.domain must be a valid website URL.`, `${prefix}.domain`);
        if (domains.has(competitorDomain)) throw new HttpError(400, 'Competitor website domains must be unique and cannot match the target company domain.', `${prefix}.domain`);
        domains.add(competitorDomain);
        return {
          companyName: name,
          domain: competitorDomain,
          linkedinCompanyUrl: linkedinUrl(entry.linkedin_company_url ?? entry.linkedinCompanyUrl, `${prefix}.linkedin_company_url`),
          industry: optionalText(entry.industry, `${prefix}.industry`, 160),
          companyDescription: optionalText(entry.company_description ?? entry.companyDescription, `${prefix}.company_description`, 2000),
        };
      });
    }
  } catch (error) {
    next(error);
    return;
  }

  const rawLocation =
    typeof body.location === 'string' ? body.location.trim() : '';
  const location = rawLocation || null;

  const rawLocationCode = body.location_code ?? body.locationCode;
  let locationCode: number | null = null;
  if (rawLocationCode !== undefined && rawLocationCode !== null && rawLocationCode !== '') {
    const parsedCode = Number(rawLocationCode);
    if (!Number.isInteger(parsedCode) || parsedCode <= 0) {
      next(new HttpError(400, 'Location code must be a positive integer.', 'location_code'));
      return;
    }
    locationCode = parsedCode;
  }

  const rawLangCode =
    typeof body.language_code === 'string'
      ? body.language_code.trim().toLowerCase()
      : typeof body.languageCode === 'string'
        ? body.languageCode.trim().toLowerCase()
        : 'en';
  const languageCode = rawLangCode || 'en';
  const rawLangName =
    typeof body.language_name === 'string'
      ? body.language_name.trim()
      : typeof body.language === 'string'
        ? body.language.trim()
        : '';
  const languageName = rawLangName || LANGUAGE_NAME_MAP[languageCode] || 'English';

  const competitorLimit = Number(body.competitor_limit ?? body.competitorLimit ?? (Array.isArray(body.competitors) ? selectedCompetitors.length : 5));
  if (
    !Number.isInteger(competitorLimit) ||
    competitorLimit < MIN_COMPETITOR_LIMIT ||
    competitorLimit > MAX_COMPETITOR_LIMIT
  ) {
    next(
      new HttpError(
        400,
        `Competitor limit must be a whole number between ${MIN_COMPETITOR_LIMIT} and ${MAX_COMPETITOR_LIMIT}.`,
        'competitor_limit',
      ),
    );
    return;
  }
  if (Array.isArray(body.competitors) && selectedCompetitors.length > 0 && competitorLimit !== selectedCompetitors.length) {
    next(new HttpError(400, 'Competitor limit must match the number of submitted competitor records.', 'competitor_limit'));
    return;
  }
  if (selectedCompetitors.length > 0 && !companyName) {
    next(new HttpError(400, 'Provide the target company name when submitting selected competitors.', 'company_name'));
    return;
  }

  const keywordLimit = Number(body.keyword_limit ?? body.keywordLimit ?? 50);
  if (!Number.isInteger(keywordLimit) || keywordLimit < 5 || keywordLimit > 500) {
    next(
      new HttpError(
        400,
        'Keyword limit must be a whole number between 5 and 500.',
        'keyword_limit',
      ),
    );
    return;
  }

  res.locals.validatedAnalysis = {
    companyName,
    domain: normalizedDomain,
    linkedinCompanyUrl,
    industry,
    companyDescription,
    productsAndServices,
    targetMarket,
    targetAudience,
    selectedCompetitors,
    location,
    locationCode,
    languageCode,
    languageName,
    competitorLimit,
    keywordLimit,
  } satisfies ValidatedCreateAnalysisBody;

  next();
}
