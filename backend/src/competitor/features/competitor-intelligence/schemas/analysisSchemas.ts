import { z } from 'zod';
import { MAX_COMPETITOR_LIMIT, MIN_COMPETITOR_LIMIT } from '../constants/analysis';
import { normalizeAndValidateDomain } from '../../../shared/utils/domainValidator';

export const analysisInputSchema = z.object({
  companyName: z.string().max(160).nullable(),
  domain: z.string().nullable().optional().refine((value) => !value || normalizeAndValidateDomain(value) !== null, 'Enter a valid domain.'),
  linkedinCompanyUrl: z.string().url().nullable(),
  industry: z.string().max(160).nullable(),
  companyDescription: z.string().max(2000).nullable(),
  productsAndServices: z.string().max(2000).nullable(),
  targetMarket: z.string().max(300).nullable(),
  targetAudience: z.string().max(1000).nullable(),
  selectedCompetitors: z.array(z.object({
    companyName: z.string().min(1).max(160),
    domain: z.string().refine((value) => normalizeAndValidateDomain(value) !== null, 'Enter a valid competitor domain.'),
    linkedinCompanyUrl: z.string().url().nullable().optional(),
    industry: z.string().max(160).nullable().optional(),
    companyDescription: z.string().max(2000).nullable().optional(),
  })).max(MAX_COMPETITOR_LIMIT),
  location: z.string().max(120).nullable(),
  locationCode: z.number().int().positive().nullable(),
  languageCode: z.string().min(2).max(12),
  languageName: z.string().min(1).max(60),
  competitorLimit: z.number().int().min(MIN_COMPETITOR_LIMIT).max(MAX_COMPETITOR_LIMIT),
  keywordLimit: z.number().int().min(5).max(500),
}).refine((input) => Boolean(input.domain || input.companyName?.trim()), 'Provide a company name or a valid target domain.');

export const analysisIdSchema = z.string().min(1).max(100).regex(/^[a-zA-Z0-9_-]+$/, 'Invalid analysis ID.');

const queryInteger = (defaultValue: number, minimum: number, maximum: number) => z.preprocess(
  (value) => value === undefined || value === '' ? defaultValue : value,
  z.coerce.number().int().min(minimum).max(maximum),
);

const analysisListQueryObjectSchema = z.object({
  page: queryInteger(1, 1, 100000),
  pageSize: queryInteger(10, 1, 100),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  status: z.enum(['all', 'pending', 'running', 'completed', 'failed']).default('all'),
  search: z.string().max(100).default(''),
  sortBy: z.enum(['companyName', 'domain', 'status', 'createdAt']).default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
}).strict();

export const analysisListQuerySchema = z.preprocess((value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  const query = value as Record<string, unknown>;
  return { ...query, ...(query.pageSize === undefined && query.limit !== undefined ? { pageSize: query.limit } : {}) };
}, analysisListQueryObjectSchema).transform(({ limit: _limit, ...query }) => {
  void _limit;
  return query;
});
