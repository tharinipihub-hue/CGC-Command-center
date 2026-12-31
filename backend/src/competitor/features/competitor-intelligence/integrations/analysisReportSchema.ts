import type { AnalysisResults } from '../models/Analysis';
import { analysisResultsSchema } from './snsWorkbenchService';
import type { ResearchPayload } from './researchPayloadTypes';
import { z } from 'zod';

export const completeReportSchema = z.object({
  executiveSummary: z.string().min(1),
  companyComparison: z.array(z.object({ domain: z.string().min(1).max(253), companyName: z.string().nullable().optional(), positioning: z.string().nullable().optional(), strengths: z.array(z.string()), weaknesses: z.array(z.string()) }).strict()).min(1),
  targetSummary: z.object({ title: z.string().nullable().optional(), metaDescription: z.string().nullable().optional(), domainAuthority: z.number().finite().nullable().optional(), organicKeywords: z.number().finite().nullable().optional(), estimatedMonthlyTraffic: z.number().finite().nullable().optional(), pagesIndexed: z.number().finite().nullable().optional() }).strict().nullable(),
  seoComparison: z.array(z.object({ label: z.string().min(1), targetValue: z.union([z.string(), z.number().finite(), z.null()]), competitorAverage: z.union([z.string(), z.number().finite(), z.null()]), unit: z.string().optional() }).strict()),
  keywordInsights: z.array(z.object({ keyword: z.string().min(1), searchVolume: z.number().finite().nullable().optional(), difficulty: z.number().finite().nullable().optional(), intent: z.string().nullable().optional(), targetRank: z.number().finite().nullable().optional(), topCompetitor: z.string().nullable().optional(), topCompetitorRank: z.number().finite().nullable().optional() }).strict()),
  websiteAnalysis: z.string(),
  linkedinAnalysis: z.string(),
  contentGaps: z.array(z.object({ topic: z.string().min(1), opportunityLevel: z.enum(['High', 'Medium', 'Low']).nullable().optional(), missingFromTarget: z.boolean().nullable().optional(), competitorsCovering: z.array(z.string()).optional(), suggestedFormat: z.string().nullable().optional() }).strict()),
  technicalSeo: z.array(z.object({ category: z.string().min(1), check: z.string().min(1), status: z.enum(['Pass', 'Warning', 'Fail', 'Unknown']), details: z.string().nullable().optional() }).strict()),
  opportunityAnalysis: z.array(z.string()),
  recommendations: z.array(z.object({ title: z.string().min(1), priority: z.enum(['High', 'Medium', 'Low']), category: z.string().min(1), impact: z.string().nullable().optional(), description: z.string().min(1) }).strict()),
  dataIntegrityLimitations: z.array(z.string()),
  providerStatusSummary: z.array(z.object({ domain: z.string().min(1).max(253), seo: z.enum(['AVAILABLE', 'NO_RESULTS', 'SOURCE_FAILED', 'SOURCE_MISSING']), linkedin: z.enum(['AVAILABLE', 'NO_RESULTS', 'SOURCE_FAILED', 'SOURCE_MISSING']), website: z.enum(['AVAILABLE', 'NO_RESULTS', 'SOURCE_FAILED', 'SOURCE_MISSING']), errors: z.array(z.string()).optional() }).strict()),
}).strict();

export class AnalysisReportValidationError extends Error {
  constructor(message: string) { super(message); this.name = 'AnalysisReportValidationError'; }
}

export function validateStructuredReport(value: unknown, payload: ResearchPayload): AnalysisResults {
  const parsed = completeReportSchema.safeParse(value);
  if (!parsed.success) throw new AnalysisReportValidationError('SCI model returned a report that does not match the required SCI report schema.');
  const allowedDomains = new Set([payload.target_domain, ...payload.competitors.map((company) => company.domain)].map((domain) => domain.toLowerCase()));
  const comparisonDomains = parsed.data.companyComparison.map((company) => company.domain.toLowerCase());
  if (comparisonDomains.length !== allowedDomains.size || new Set(comparisonDomains).size !== comparisonDomains.length || comparisonDomains.some((domain) => !allowedDomains.has(domain))) {
    const required = [...payload.competitors.map((company) => company.domain), payload.target_domain].join(', ');
    const returned = parsed.data.companyComparison.map((company) => company.domain).slice(0, 12).join(', ');
    throw new AnalysisReportValidationError(`Company domains must be exactly one each of: ${required}. Model returned: ${returned || 'none'}.`);
  }
  const base = analysisResultsSchema.parse(parsed.data);
  const providerStatusSummary = [payload.source_research!.target, ...payload.source_research!.competitors].map((company) => ({
    domain: company.domain,
    seo: company.seo.status,
    linkedin: company.linkedin.status,
    website: company.website.status,
    errors: [company.seo.error, company.linkedin.error, company.website.error].filter((error): error is string => Boolean(error)),
  }));
  return { ...base, providerStatusSummary };
}
