import { env } from '../../../shared/config/env';
import { inflateRawSync } from 'node:zlib';
import pdfParse from 'pdf-parse';
import {
  AnalysisResults,
  AnalysisWorkflowStatus,
  CompetitorEntry,
} from '../models/Analysis';
import { z } from 'zod';
import type { ResearchPayload } from './researchPayloadTypes';

const callbackStatusSchema = z.preprocess(
  (value) => typeof value === 'string' ? value.trim().toLowerCase() : value,
  z.enum(['pending', 'queued', 'running', 'processing', 'completed', 'complete', 'succeeded', 'success', 'failed', 'error']),
);
const callbackRecordArray = z.array(z.record(z.string(), z.unknown())).max(1000);
// This mirrors AnalysisResults and its nested interfaces in models/Analysis.ts.
// Validate the report fields before storing the SNS Workbench response.
const nullableMetric = z.union([z.string(), z.number().finite(), z.null()]);
const targetSummarySchema = z.object({
  title: z.string().nullable().optional(),
  metaDescription: z.string().nullable().optional(),
  domainAuthority: z.number().finite().nullable().optional(),
  organicKeywords: z.number().finite().nullable().optional(),
  estimatedMonthlyTraffic: z.number().finite().nullable().optional(),
  pagesIndexed: z.number().finite().nullable().optional(),
}).passthrough();
export const analysisResultsSchema = z.object({
  executiveSummary: z.string().nullable().optional(),
  companyComparison: z.array(z.object({ domain: z.string().min(1).max(253), companyName: z.string().nullable().optional(), positioning: z.string().nullable().optional(), strengths: z.array(z.string()).optional(), weaknesses: z.array(z.string()).optional() }).passthrough()).nullable().optional(),
  websiteAnalysis: z.string().nullable().optional(),
  linkedinAnalysis: z.string().nullable().optional(),
  opportunityAnalysis: z.array(z.string()).nullable().optional(),
  dataIntegrityLimitations: z.array(z.string()).nullable().optional(),
  providerStatusSummary: z.array(z.object({ domain: z.string().min(1).max(253), seo: z.string(), linkedin: z.string(), website: z.string(), errors: z.array(z.string()).optional() }).passthrough()).nullable().optional(),
  targetSummary: targetSummarySchema.nullable().optional(),
  seoComparison: z.array(z.object({ label: z.string().min(1), targetValue: nullableMetric, competitorAverage: nullableMetric, unit: z.string().optional() }).passthrough()).nullable().optional(),
  keywordInsights: z.array(z.object({ keyword: z.string().min(1), searchVolume: z.number().finite().nullable().optional(), difficulty: z.number().finite().nullable().optional(), intent: z.string().nullable().optional(), targetRank: z.number().finite().nullable().optional(), topCompetitor: z.string().nullable().optional(), topCompetitorRank: z.number().finite().nullable().optional() }).passthrough()).nullable().optional(),
  contentGaps: z.array(z.object({ topic: z.string().min(1), opportunityLevel: z.enum(['High', 'Medium', 'Low']).nullable().optional(), missingFromTarget: z.boolean().nullable().optional(), competitorsCovering: z.array(z.string()).optional(), suggestedFormat: z.string().nullable().optional() }).passthrough()).nullable().optional(),
  technicalSeo: z.array(z.object({ category: z.string().min(1), check: z.string().min(1), status: z.enum(['Pass', 'Warning', 'Fail', 'Unknown']), details: z.string().nullable().optional() }).passthrough()).nullable().optional(),
  recommendations: z.array(z.object({ title: z.string().min(1), priority: z.enum(['High', 'Medium', 'Low']), category: z.string().min(1), impact: z.string().nullable().optional(), description: z.string().min(1) }).passthrough()).nullable().optional(),
  competitiveScores: z.object({ methodologyVersion: z.string(), formula: z.string(), companies: z.array(z.object({ domain: z.string(), companyName: z.string().nullable(), overallScore: z.number().finite().nullable(), confidence: z.enum(['high', 'medium', 'low', 'insufficient']), availableDimensions: z.number().int().nonnegative(), dimensions: z.array(z.object({ key: z.string(), label: z.string(), score: z.number().finite().nullable(), evidence: z.string() })) })) }).nullable().optional(),
  chartData: z.array(z.object({ key: z.string(), title: z.string(), explanation: z.string(), unit: z.string(), items: z.array(z.object({ domain: z.string(), companyName: z.string().nullable(), value: z.number().finite().nullable() })) })).nullable().optional(),
  competitorsCount: z.number().finite().nullable().optional(),
  keywordsCount: z.number().finite().nullable().optional(),
  recommendationsCount: z.number().finite().nullable().optional(),
}).passthrough();
// Keep the two inline base64 artifacts plus analysis JSON below Express's 25 MB callback limit.
const MAX_INLINE_ARTIFACT_CHARS = 9_000_000;
const callbackCompetitorSchema = z.object({
  domain: z.string().min(1).max(253).optional(),
  url: z.string().min(1).max(2048).optional(),
  website: z.string().min(1).max(2048).optional(),
  host: z.string().min(1).max(253).optional(),
  name: z.string().max(500).nullable().optional(),
  companyName: z.string().max(500).nullable().optional(),
  company_name: z.string().max(500).nullable().optional(),
  overlapScore: z.number().finite().nullable().optional(),
  overlap_score: z.number().finite().nullable().optional(),
  estimatedTraffic: z.number().finite().nullable().optional(),
  estimated_traffic: z.number().finite().nullable().optional(),
  domainAuthority: z.number().finite().nullable().optional(),
  domain_authority: z.number().finite().nullable().optional(),
  commonKeywords: z.number().finite().nullable().optional(),
  common_keywords: z.number().finite().nullable().optional(),
}).passthrough().refine((entry) => Boolean(entry.domain || entry.url || entry.website || entry.host), 'Competitor result needs a domain or website.');
const callbackStructuredDataSchema = z.object({
  status: callbackStatusSchema.nullable().optional(),
  competitors: z.array(callbackCompetitorSchema).max(30).optional(),
  seoComparison: callbackRecordArray.optional(),
  seo_comparison: callbackRecordArray.optional(),
  keywordInsights: callbackRecordArray.optional(),
  keyword_insights: callbackRecordArray.optional(),
  keywords: callbackRecordArray.optional(),
  recommendations: callbackRecordArray.optional(),
  contentGaps: callbackRecordArray.optional(),
  content_gaps: callbackRecordArray.optional(),
  technicalSeo: callbackRecordArray.optional(),
  technical_seo: callbackRecordArray.optional(),
  xlsxData: z.string().max(MAX_INLINE_ARTIFACT_CHARS).nullable().optional(),
  xlsx_data: z.string().max(MAX_INLINE_ARTIFACT_CHARS).nullable().optional(),
  excelData: z.string().max(MAX_INLINE_ARTIFACT_CHARS).nullable().optional(),
  excel_data: z.string().max(MAX_INLINE_ARTIFACT_CHARS).nullable().optional(),
  targetSummary: z.record(z.string(), z.unknown()).optional(),
  target_summary: z.record(z.string(), z.unknown()).optional(),
  providerStatusSummary: callbackRecordArray.optional(),
  provider_status_summary: callbackRecordArray.optional(),
}).passthrough();

const workbenchResponseDataSchema = z.object({
    analysis_id: z.string().min(1).max(100).optional(),
    analysisId: z.string().min(1).max(100).optional(),
    status: callbackStatusSchema.nullable().optional(),
    execution_id: z.union([z.string().min(1).max(200), z.number().finite()]).optional(),
    executionId: z.union([z.string().min(1).max(200), z.number().finite()]).optional(),
    workflow_execution_id: z.union([z.string().min(1).max(200), z.number().finite()]).optional(),
    workflowExecutionId: z.union([z.string().min(1).max(200), z.number().finite()]).optional(),
    run_id: z.union([z.string().min(1).max(200), z.number().finite()]).optional(),
    job_id: z.union([z.string().min(1).max(200), z.number().finite()]).optional(),
    data: callbackStructuredDataSchema.optional(),
    result: callbackStructuredDataSchema.nullable().optional(),
    competitors: z.array(callbackCompetitorSchema).max(30).optional(),
    pdf_report_url: z.string().url().max(2048).optional(),
    pdfReportUrl: z.string().url().max(2048).optional(),
    excel_report_url: z.string().url().max(2048).optional(),
    excelReportUrl: z.string().url().max(2048).optional(),
    pdfData: z.string().max(MAX_INLINE_ARTIFACT_CHARS).nullable().optional(),
    pdf_data: z.string().max(MAX_INLINE_ARTIFACT_CHARS).nullable().optional(),
    xlsxData: z.string().max(MAX_INLINE_ARTIFACT_CHARS).nullable().optional(),
    xlsx_data: z.string().max(MAX_INLINE_ARTIFACT_CHARS).nullable().optional(),
    excelData: z.string().max(MAX_INLINE_ARTIFACT_CHARS).nullable().optional(),
    excel_data: z.string().max(MAX_INLINE_ARTIFACT_CHARS).nullable().optional(),
    timestamp: z.string().datetime({ offset: true }).optional(),
    completedAt: z.string().datetime({ offset: true }).optional(),
    completed_at: z.string().datetime({ offset: true }).optional(),
    createdAt: z.string().datetime({ offset: true }).optional(),
    updatedAt: z.string().datetime({ offset: true }).optional(),
    errorMessage: z.string().max(2000).nullable().optional(),
    error_message: z.string().max(2000).nullable().optional(),
    error: z.union([z.string().max(2000), z.object({ code: z.string().max(100).optional(), message: z.string().max(2000).optional() }).passthrough()]).optional(),
  }).passthrough();

export const workbenchResponseSchema = z.union([
  z.null(),
  workbenchResponseDataSchema,
  z.object({
    items: z.array(z.object({
      json: z.object({ _responseData: workbenchResponseDataSchema }).passthrough(),
    }).passthrough()).min(1),
  }).passthrough(),
]);

export const workbenchCallbackSchema = workbenchResponseSchema.refine((value) => {
  if (!value || typeof value !== 'object') return false;
  const outer = value as Record<string, unknown>;
  const items = Array.isArray(outer.items) ? outer.items : [];
  const itemData = items[0] && typeof items[0] === 'object' ? (items[0] as Record<string, unknown>).json : null;
  const nested = itemData && typeof itemData === 'object' ? (itemData as Record<string, unknown>)._responseData : null;
  const data = nested && typeof nested === 'object' ? nested as Record<string, unknown> : outer;
  const innerData = data.data && typeof data.data === 'object' ? data.data as Record<string, unknown>
    : data.result && typeof data.result === 'object' ? data.result as Record<string, unknown> : null;
  return typeof (data.status ?? innerData?.status) === 'string';
}, 'Callback must include a supported workflow status.');

const providerResultRequestSchema = z.object({
  status: z.enum(['AVAILABLE', 'NO_RESULTS', 'SOURCE_FAILED', 'SOURCE_MISSING']),
  collectedAt: z.string().optional(),
  data: z.record(z.string(), z.unknown()).nullable().optional(),
  error: z.string().nullable().optional(),
}).passthrough();
const companyResearchRequestSchema = z.object({
  domain: z.string().min(1).max(253),
  seo: providerResultRequestSchema,
  linkedin: providerResultRequestSchema,
  website: providerResultRequestSchema,
}).passthrough();

export type WorkbenchRequestPayload = ResearchPayload & { idempotency_key: string };

export const workbenchRequestSchema = z.object({
  analysis_id: z.string().min(1).max(100),
  idempotency_key: z.string().min(1).max(200),
  callback: z.object({ analysis_id: z.string().min(1).max(100), url: z.string().url().max(2048) }).strict(),
  target_domain: z.string().min(1).max(253),
  company_context: z.object({
    company_name: z.string().nullable().optional(), industry: z.string().nullable().optional(),
    description: z.string().nullable().optional(), products_and_services: z.string().nullable().optional(),
    target_market: z.string().nullable().optional(), target_audience: z.string().nullable().optional(),
  }).passthrough().optional(),
  linkedin_url: z.string().url().optional(),
  location_code: z.number().int().optional(),
  language_code: z.string().min(1).max(32),
  keyword_limit: z.number().int().positive(),
  competitors: z.array(z.object({
    domain: z.string().min(1).max(253),
    linkedin_url: z.string().url().optional(), company_name: z.string().max(160).optional(),
    industry: z.string().nullable().optional(), description: z.string().nullable().optional(),
  }).passthrough()).max(30),
  source_research: z.object({
    target: companyResearchRequestSchema,
    competitors: z.array(companyResearchRequestSchema).max(30),
    competitorDiscovery: providerResultRequestSchema.optional(),
    discoveredCompetitors: z.array(z.object({ companyName: z.string(), domain: z.string() })).optional(),
    targetDomainResolution: providerResultRequestSchema.optional(),
  }).passthrough(),
}).strict().superRefine((payload, context) => {
  if (payload.callback.analysis_id !== payload.analysis_id) context.addIssue({ code: 'custom', path: ['callback', 'analysis_id'], message: 'Callback analysis ID must match request analysis ID.' });
  if (payload.target_domain.toLowerCase() !== payload.source_research.target.domain.toLowerCase()) context.addIssue({ code: 'custom', path: ['source_research', 'target', 'domain'], message: 'Target research domain must match target_domain.' });
  const requested = new Set(payload.competitors.map((company) => company.domain.toLowerCase()));
  const researched = new Set(payload.source_research.competitors.map((company) => company.domain.toLowerCase()));
  if (requested.size !== researched.size || [...requested].some((domain) => !researched.has(domain))) context.addIssue({ code: 'custom', path: ['source_research', 'competitors'], message: 'Competitor research domains must match the submitted competitor list.' });
});

export interface NormalizedWorkbenchResponse {
  status: AnalysisWorkflowStatus;
  workflowExecutionId: string | null;
  competitors: CompetitorEntry[] | null;
  results: AnalysisResults | null;
  pdfReportUrl: string | null;
  pdfReportData: Buffer | null;
  excelReportData: Buffer | null;
  excelReportUrl: string | null;
  errorMessage: string | null;
  completedAt: Date | null;
}

export type WorkbenchConnectionState = 'configured' | 'not_configured';

export class WorkbenchRequestError extends Error {
  constructor(message: string, public readonly retryable: boolean, public readonly statusCode?: number, public readonly retryAfterMs?: number) {
    super(message);
    this.name = 'WorkbenchRequestError';
  }
}

/** Parses standard retry headers forwarded by SNS Workbench. */
export function retryDelayFromHeaders(headers: Headers, now = Date.now()): number | undefined {
  const candidates: number[] = [];
  const retryAfter = headers.get('retry-after')?.trim();
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const dateDelay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(retryAfter) - now;
    if (Number.isFinite(dateDelay) && dateDelay > 0) candidates.push(dateDelay);
  }
  const reset = headers.get('x-ratelimit-reset-tokens')?.trim();
  if (reset) {
    const match = reset.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m)?$/i);
    if (match) {
      const value = Number(match[1]);
      const unit = (match[2] || 's').toLowerCase();
      const delay = value * (unit === 'ms' ? 1 : unit === 'm' ? 60_000 : 1000);
      if (Number.isFinite(delay) && delay > 0) candidates.push(delay);
    }
  }
  return candidates.length ? Math.min(15 * 60_000, Math.max(...candidates)) : undefined;
}

export function getWorkbenchStatus(): {
  state: WorkbenchConnectionState;
  message: string;
} {
  if (!env.snsWorkbench.webhookUrl) {
    return {
      state: 'not_configured',
      message: 'SCI_WORKBENCH_WEBHOOK_URL is not configured on the backend.',
    };
  }
  if (!env.publicBackendUrl) {
    return {
      state: 'not_configured',
      message: 'PUBLIC_BACKEND_URL must be the real, publicly reachable HTTPS base URL for this Express backend before SCI can receive Workbench callbacks.',
    };
  }
  if (!env.snsWorkbench.callbackSecret) {
    return {
      state: 'not_configured',
      message: 'SCI_WORKBENCH_CALLBACK_SECRET must match the x-webhook-secret header configured on the Workbench callback step.',
    };
  }
  return {
      state: 'configured',
      message: 'SCI document-generation webhook and callback settings are present. PDF/XLSX generation is confirmed only after a successful callback with verified artifacts.',
  };
}

function buildAuthHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  const { apiKey, authHeader, authValue } = env.snsWorkbench;

  if (authValue) {
    headers[authHeader || 'Authorization'] = authValue;
  } else if (apiKey) {
    if (authHeader && authHeader.toLowerCase() !== 'authorization') {
      headers[authHeader] = apiKey;
    } else {
      headers.Authorization = `Bearer ${apiKey}`;
    }
  }

  return headers;
}

function pickString(...candidates: unknown[]): string | null {
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return null;
}

function pickNumber(...candidates: unknown[]): number | null {
  for (const val of candidates) {
    if (typeof val === 'number' && Number.isFinite(val)) {
      return val;
    }
  }
  return null;
}

function normalizeCompetitors(raw: unknown): CompetitorEntry[] | null {
  if (!Array.isArray(raw)) return null;
  const list: CompetitorEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const domain = pickString(obj.domain, obj.url, obj.website, obj.host);
    if (!domain) continue;
    list.push({
      name: pickString(obj.name, obj.companyName, obj.company_name),
      domain,
      overlapScore: pickNumber(obj.overlapScore, obj.overlap_score, obj.overlap),
      estimatedTraffic: pickNumber(obj.estimatedTraffic, obj.estimated_traffic, obj.traffic),
      domainAuthority: pickNumber(obj.domainAuthority, obj.domain_authority, obj.da),
      commonKeywords: pickNumber(obj.commonKeywords, obj.common_keywords),
    });
  }
  return list.length > 0 ? list : null;
}

export function normalizeWorkbenchPayload(raw: unknown): NormalizedWorkbenchResponse {
  const validated = workbenchResponseSchema.safeParse(raw);
  if (!validated.success) {
    console.error('[SNS Workbench] Invalid payload:', JSON.stringify(raw)?.slice(0, 1500), JSON.stringify(validated.error.issues));
    throw new Error('SNS Workbench returned a response with an invalid structure.');
  }
  raw = validated.data;
  if (!raw || typeof raw !== 'object') {
    return {
      status: 'running',
      workflowExecutionId: null,
      competitors: null,
      results: null,
      pdfReportUrl: null,
      pdfReportData: null,
      excelReportData: null,
      excelReportUrl: null,
      errorMessage: null,
      completedAt: null,
    };
  }

  const envelope = raw as Record<string, unknown>;
  const firstItem = Array.isArray(envelope.items)
    ? envelope.items[0] as Record<string, unknown> | undefined
    : undefined;
  const itemJson = firstItem?.json && typeof firstItem.json === 'object'
    ? firstItem.json as Record<string, unknown>
    : null;
  const responseData = itemJson?._responseData && typeof itemJson._responseData === 'object'
    ? itemJson._responseData as Record<string, unknown>
    : null;
  const data = responseData ?? envelope;
  const nestedData =
    data.data && typeof data.data === 'object'
      ? (data.data as Record<string, unknown>)
      : data.result && typeof data.result === 'object'
        ? (data.result as Record<string, unknown>)
        : data;

  const workflowExecutionId = pickString(
    data.workflowExecutionId,
    data.workflow_execution_id,
    data.executionId,
    data.execution_id,
    data.run_id,
    data.job_id,
    nestedData.executionId,
    nestedData.execution_id,
  );

  const rawStatus = (
    pickString(data.status, nestedData.status) || ''
  ).toLowerCase();
  const completedAtValue = pickString(data.completedAt, data.completed_at, nestedData.completedAt, nestedData.completed_at);
  const completedAt = completedAtValue && Number.isFinite(Date.parse(completedAtValue)) ? new Date(completedAtValue) : null;

  const pdfReportUrl = pickString(
    data.pdfReportUrl,
    data.pdf_report_url,
    data.pdfUrl,
    data.pdf_url,
    nestedData.pdfReportUrl,
    nestedData.pdf_report_url,
    nestedData.pdfUrl,
    nestedData.pdf_url,
  );

  const excelReportUrl = pickString(
    data.excelReportUrl,
    data.excel_report_url,
    data.excelUrl,
    data.excel_url,
    nestedData.excelReportUrl,
    nestedData.excel_report_url,
    nestedData.excelUrl,
    nestedData.excel_url,
  );

  const encodedPdf = pickString(data.pdfData, data.pdf_data, nestedData.pdfData, nestedData.pdf_data);
  let pdfReportData: Buffer | null = null;
  if (encodedPdf) {
    const base64 = encodedPdf.replace(/^data:application\/pdf;base64,/i, '').replace(/\s+/g, '');
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) {
      throw new Error('SNS Workbench returned invalid base64 PDF data.');
    }
    const decoded = Buffer.from(base64, 'base64');
    if (decoded.length === 0 || decoded.length > 10_500_000 || decoded.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new Error('SNS Workbench returned an invalid or oversized PDF file.');
    }
    pdfReportData = decoded;
  }

  const encodedExcel = pickString(
    data.xlsxData,
    data.xlsx_data,
    data.excelData,
    data.excel_data,
    nestedData.xlsxData,
    nestedData.xlsx_data,
    nestedData.excelData,
    nestedData.excel_data,
  );
  let excelReportData: Buffer | null = null;
  if (encodedExcel) {
    const base64 = encodedExcel.replace(/^data:application\/vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet;base64,/i, '').replace(/\s+/g, '');
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(base64)) {
      throw new Error('SNS Workbench returned invalid base64 Excel data.');
    }
    const decoded = Buffer.from(base64, 'base64');
    if (decoded.length === 0 || decoded.length > 10_500_000 || decoded.subarray(0, 4).toString('binary') !== 'PK\x03\x04') {
      throw new Error('SNS Workbench returned an invalid or oversized XLSX file.');
    }
    excelReportData = decoded;
  }

  const competitors = normalizeCompetitors(
    nestedData.competitors ?? data.competitors,
  );

  const rawResults =
    (nestedData.results && typeof nestedData.results === 'object'
      ? (nestedData.results as Record<string, unknown>)
      : nestedData) || {};

  const keywordInsights = Array.isArray(rawResults.keywordInsights)
    ? rawResults.keywordInsights
    : Array.isArray(rawResults.keyword_insights)
      ? rawResults.keyword_insights
      : Array.isArray(rawResults.keywords)
        ? rawResults.keywords
        : null;

  const recommendations = Array.isArray(rawResults.recommendations)
    ? rawResults.recommendations
    : null;

  const contentGaps = Array.isArray(rawResults.contentGaps)
    ? rawResults.contentGaps
    : Array.isArray(rawResults.content_gaps)
      ? rawResults.content_gaps
      : null;

  const technicalSeo = Array.isArray(rawResults.technicalSeo)
    ? rawResults.technicalSeo
    : Array.isArray(rawResults.technical_seo)
      ? rawResults.technical_seo
      : null;

  const seoComparison = Array.isArray(rawResults.seoComparison)
    ? rawResults.seoComparison
    : Array.isArray(rawResults.seo_comparison)
      ? rawResults.seo_comparison
      : null;

  const targetSummary =
    rawResults.targetSummary && typeof rawResults.targetSummary === 'object'
      ? (rawResults.targetSummary as AnalysisResults['targetSummary'])
      : rawResults.target_summary && typeof rawResults.target_summary === 'object'
        ? (rawResults.target_summary as AnalysisResults['targetSummary'])
        : null;

  const executiveSummary = pickString(rawResults.executiveSummary, rawResults.executive_summary) ?? null;
  const companyComparison = Array.isArray(rawResults.companyComparison) ? rawResults.companyComparison : Array.isArray(rawResults.company_comparison) ? rawResults.company_comparison : null;
  const websiteAnalysis = pickString(rawResults.websiteAnalysis, rawResults.website_analysis) ?? null;
  const linkedinAnalysis = pickString(rawResults.linkedinAnalysis, rawResults.linkedin_analysis) ?? null;
  const opportunityAnalysis = Array.isArray(rawResults.opportunityAnalysis) ? rawResults.opportunityAnalysis : Array.isArray(rawResults.opportunity_analysis) ? rawResults.opportunity_analysis : null;
  const dataIntegrityLimitations = Array.isArray(rawResults.dataIntegrityLimitations) ? rawResults.dataIntegrityLimitations : Array.isArray(rawResults.data_integrity_limitations) ? rawResults.data_integrity_limitations : null;
  const providerStatusSummary = Array.isArray(rawResults.providerStatusSummary) ? rawResults.providerStatusSummary : Array.isArray(rawResults.provider_status_summary) ? rawResults.provider_status_summary : null;

  const hasStructuredResults = Boolean(
    competitors ||
      keywordInsights ||
      recommendations ||
      contentGaps ||
      technicalSeo ||
      seoComparison ||
      targetSummary ||
      executiveSummary || companyComparison || websiteAnalysis || linkedinAnalysis || opportunityAnalysis || dataIntegrityLimitations || providerStatusSummary ||
      pdfReportUrl ||
      excelReportUrl,
  );

  let status: AnalysisWorkflowStatus = 'running';
  if (rawStatus === 'failed' || rawStatus === 'error') {
    status = 'failed';
  } else if (
    rawStatus === 'completed' ||
    rawStatus === 'complete' ||
    rawStatus === 'succeeded' ||
      rawStatus === 'success'
  ) {
    status = 'completed';
  } else if (rawStatus === 'pending' || rawStatus === 'queued') {
    status = 'pending';
  }

  const errorMessage =
    status === 'failed'
      ? pickString(data.errorMessage, data.error_message, data.error, data.message) ||
        'Workflow execution failed in SNS Agent Workbench.'
      : null;

  const candidateResults: unknown = hasStructuredResults
    ? {
        executiveSummary,
        companyComparison,
        websiteAnalysis,
        linkedinAnalysis,
        opportunityAnalysis,
        dataIntegrityLimitations,
        providerStatusSummary,
        targetSummary,
        seoComparison: seoComparison as AnalysisResults['seoComparison'],
        keywordInsights: keywordInsights as AnalysisResults['keywordInsights'],
        contentGaps: contentGaps as AnalysisResults['contentGaps'],
        technicalSeo: technicalSeo as AnalysisResults['technicalSeo'],
        recommendations: recommendations as AnalysisResults['recommendations'],
        competitiveScores: rawResults.competitiveScores as AnalysisResults['competitiveScores'],
        chartData: rawResults.chartData as AnalysisResults['chartData'],
        competitorsCount:
          pickNumber(rawResults.competitorsCount, rawResults.competitors_count) ??
          (competitors ? competitors.length : null),
        keywordsCount:
          pickNumber(rawResults.keywordsCount, rawResults.keywords_count) ??
          (keywordInsights ? keywordInsights.length : null),
        recommendationsCount:
          pickNumber(rawResults.recommendationsCount, rawResults.recommendations_count) ??
          (recommendations ? recommendations.length : null),
      }
    : null;
  const parsedResults = candidateResults === null ? null : analysisResultsSchema.safeParse(candidateResults);
  if (parsedResults && !parsedResults.success) {
    throw new Error(`SNS Workbench report does not match the SCI results schema: ${parsedResults.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`);
  }
  const results: AnalysisResults | null = parsedResults?.success ? parsedResults.data as AnalysisResults : null;

  return {
    status,
    workflowExecutionId,
    competitors,
    results,
    pdfReportUrl,
    pdfReportData,
    excelReportData,
    excelReportUrl,
    errorMessage,
    completedAt,
  };
}

function validatePdf(data: Buffer): boolean {
  if (data.length <= 100 || data.length > 10_500_000 || data.subarray(0, 5).toString('ascii') !== '%PDF-') return false;
  const tail = data.subarray(Math.max(0, data.length - 2048)).toString('latin1');
  return tail.includes('%%EOF') && /\/Root\s+\d+\s+\d+\s+R/.test(data.toString('latin1')) && /startxref\s+\d+/.test(tail);
}

async function validatePdfIntegrity(data: Buffer): Promise<boolean> {
  if (!validatePdf(data)) return false;
  const parserApi = pdfParse as unknown as { PDFParse?: new (options: { data: Buffer }) => { getInfo: () => Promise<{ total: number }>; destroy: () => Promise<void> } };
  if (!parserApi.PDFParse) return false;
  const parser = new parserApi.PDFParse({ data });
  try {
    const info = await parser.getInfo();
    return Number.isInteger(info.total) && info.total > 0;
  } catch {
    return false;
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let bit = 0; bit < 8; bit += 1) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
    table[n] = value >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let value = 0xffffffff;
  for (const byte of data) value = (crcTable[(value ^ byte) & 0xff] ^ (value >>> 8)) >>> 0;
  return (value ^ 0xffffffff) >>> 0;
}

function validateXlsx(data: Buffer): boolean {
  if (data.length < 100 || data.length > 10_500_000) return false;
  const eocdSignature = 0x06054b50;
  const centralSignature = 0x02014b50;
  const localSignature = 0x04034b50;
  let eocd = -1;
  for (let offset = data.length - 22; offset >= Math.max(0, data.length - 65_557); offset -= 1) {
    if (data.readUInt32LE(offset) === eocdSignature) { eocd = offset; break; }
  }
  if (eocd < 0 || eocd + 22 > data.length) return false;
  const entries = data.readUInt16LE(eocd + 10);
  const directorySize = data.readUInt32LE(eocd + 12);
  const directoryOffset = data.readUInt32LE(eocd + 16);
  if (!entries || directoryOffset + directorySize > eocd) return false;
  const required = new Set(['[Content_Types].xml', 'xl/workbook.xml']);
  let cursor = directoryOffset;
  try {
    for (let i = 0; i < entries; i += 1) {
      if (cursor + 46 > data.length || data.readUInt32LE(cursor) !== centralSignature) return false;
      const method = data.readUInt16LE(cursor + 10);
      const expectedCrc = data.readUInt32LE(cursor + 16);
      const compressedSize = data.readUInt32LE(cursor + 20);
      const uncompressedSize = data.readUInt32LE(cursor + 24);
      const nameLength = data.readUInt16LE(cursor + 28);
      const extraLength = data.readUInt16LE(cursor + 30);
      const commentLength = data.readUInt16LE(cursor + 32);
      const localOffset = data.readUInt32LE(cursor + 42);
      const entryEnd = cursor + 46 + nameLength + extraLength + commentLength;
      if (entryEnd > data.length || localOffset + 30 > data.length || data.readUInt32LE(localOffset) !== localSignature) return false;
      const name = data.subarray(cursor + 46, cursor + 46 + nameLength).toString('utf8');
      if (required.has(name)) {
        const localNameLength = data.readUInt16LE(localOffset + 26);
        const localExtraLength = data.readUInt16LE(localOffset + 28);
        const contentOffset = localOffset + 30 + localNameLength + localExtraLength;
        const contentEnd = contentOffset + compressedSize;
        if (contentEnd > data.length) return false;
        const compressed = data.subarray(contentOffset, contentEnd);
        const uncompressed = method === 0 ? compressed : method === 8 ? inflateRawSync(compressed) : null;
        if (!uncompressed || uncompressed.length !== uncompressedSize || crc32(uncompressed) !== expectedCrc) return false;
        if (name === 'xl/workbook.xml' && !/<workbook(?:\s|>)/i.test(uncompressed.toString('utf8'))) return false;
        if (name === '[Content_Types].xml' && !/<Types(?:\s|>)/i.test(uncompressed.toString('utf8'))) return false;
        required.delete(name);
      }
      cursor = entryEnd;
    }
  } catch { return false; }
  return required.size === 0 && cursor === directoryOffset + directorySize;
}

function allowedArtifactHosts(): Set<string> {
  const hosts = new Set(env.snsWorkbench.artifactHosts);
  try { hosts.add(new URL(env.snsWorkbench.webhookUrl).hostname.toLowerCase()); } catch { /* webhook may be unconfigured */ }
  return hosts;
}

async function fetchReportArtifact(urlValue: string, expected: 'pdf' | 'xlsx'): Promise<Buffer> {
  let url: URL;
  try { url = new URL(urlValue); } catch { throw new Error('SNS Workbench returned an invalid report URL.'); }
  if (url.protocol !== 'https:' || url.username || url.password || !allowedArtifactHosts().has(url.hostname.toLowerCase())) {
    throw new Error('SNS Workbench report URL is not on the configured secure artifact host allowlist.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), env.snsWorkbench.timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: 'error' });
    const mime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const expectedMime = expected === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if (!response.ok || mime !== expectedMime) throw new Error(`SNS Workbench ${expected.toUpperCase()} artifact failed URL or MIME validation.`);
    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (declaredLength > 10_500_000) throw new Error(`SNS Workbench ${expected.toUpperCase()} artifact exceeds the size limit.`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (expected === 'pdf' ? !(await validatePdfIntegrity(bytes)) : !validateXlsx(bytes)) throw new Error(`SNS Workbench returned an invalid ${expected.toUpperCase()} artifact.`);
    return bytes;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') throw new Error(`SNS Workbench ${expected.toUpperCase()} artifact download timed out.`);
    throw error;
  } finally { clearTimeout(timer); }
}

export class SnsWorkbenchService {
  getConnectionStatus(): ReturnType<typeof getWorkbenchStatus> { return getWorkbenchStatus(); }

  async verifyReportArtifacts(normalized: NormalizedWorkbenchResponse): Promise<NormalizedWorkbenchResponse> {
    const next = { ...normalized };
    if (!next.pdfReportData && next.pdfReportUrl) next.pdfReportData = await fetchReportArtifact(next.pdfReportUrl, 'pdf');
    if (!next.excelReportData && next.excelReportUrl) next.excelReportData = await fetchReportArtifact(next.excelReportUrl, 'xlsx');
    if (next.pdfReportData && !(await validatePdfIntegrity(next.pdfReportData))) throw new Error('SNS Workbench returned an invalid PDF artifact.');
    if (next.excelReportData && !validateXlsx(next.excelReportData)) throw new Error('SNS Workbench returned an invalid XLSX artifact.');
    return next;
  }

  hasRequiredReports(normalized: NormalizedWorkbenchResponse): boolean {
    return Boolean(normalized.pdfReportData && validatePdf(normalized.pdfReportData) && normalized.excelReportData && validateXlsx(normalized.excelReportData));
  }

  async executeWorkflow(
    payload: WorkbenchRequestPayload,
  ): Promise<NormalizedWorkbenchResponse> {
    const validatedPayload = workbenchRequestSchema.safeParse(payload);
    if (!validatedPayload.success) {
      throw new Error('SNS Workbench request failed backend validation.');
    }
    const webhookUrl = env.snsWorkbench.webhookUrl;
    if (!webhookUrl) {
      throw new Error(
        'SCI_WORKBENCH_WEBHOOK_URL is not configured on the backend server.',
      );
    }
    const callbackSettings = getWorkbenchStatus();
    if (callbackSettings.state !== 'configured' || !payload.callback?.url || payload.callback.analysis_id !== payload.analysis_id) {
      throw new Error(callbackSettings.state !== 'configured'
        ? callbackSettings.message
        : 'SCI Workbench dispatch requires a callback URL correlated to the analysis ID.');
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), env.snsWorkbench.timeoutMs);

    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: { ...buildAuthHeaders(), 'Idempotency-Key': payload.idempotency_key },
        body: JSON.stringify(validatedPayload.data),
        signal: controller.signal,
      });

      const responseText = await response.text();
      let parsedBody: unknown = null;
      if (responseText) {
        try {
          parsedBody = JSON.parse(responseText);
        } catch {
          parsedBody = { rawText: responseText };
        }
      }

      if (response.status === 401 || response.status === 403) {
        throw new WorkbenchRequestError(
          `SNS Workbench authentication failed (HTTP ${response.status}). Check server webhook credentials.`,
          false,
          response.status,
        );
      }

      if (response.status === 400 || response.status === 422) {
        const msg =
          parsedBody &&
          typeof parsedBody === 'object' &&
          'message' in parsedBody &&
          typeof (parsedBody as { message: unknown }).message === 'string'
            ? (parsedBody as { message: string }).message
            : `SNS Workbench rejected the payload (HTTP ${response.status}).`;
        throw new WorkbenchRequestError(msg, false, response.status);
      }

      if (!response.ok) {
        throw new WorkbenchRequestError(
          `SNS Workbench returned HTTP ${response.status}.`,
          response.status === 429 || response.status >= 500,
          response.status,
          response.status === 429 ? retryDelayFromHeaders(response.headers) : undefined,
        );
      }

      return this.verifyReportArtifacts(normalizeWorkbenchPayload(parsedBody));
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        throw new WorkbenchRequestError(
          `SNS Workbench request timed out after ${env.snsWorkbench.timeoutMs}ms.`,
          false,
        );
      }
      if (error instanceof TypeError) {
        const cause = error.cause && typeof error.cause === 'object' ? error.cause as { code?: unknown } : null;
        const code = typeof cause?.code === 'string' ? cause.code : '';
        const safeToRetry = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(code);
        throw new WorkbenchRequestError('SNS Workbench could not be reached before the request was sent.', safeToRetry);
      }
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

export const snsWorkbenchService = new SnsWorkbenchService();
