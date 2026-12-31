import mongoose, { Document, Schema } from 'mongoose';
import { MAX_COMPETITOR_LIMIT, MIN_COMPETITOR_LIMIT } from '../constants/analysis';
import type { ProviderResearch, ProviderResult } from '../integrations/providerResearchService';

export type AnalysisWorkflowStatus = 'pending' | 'running' | 'completed' | 'failed';
export type AnalysisProcessingStage = 'queued' | 'collecting_research' | 'workbench_processing' | 'completed' | 'failed';

export interface CompetitorEntry {
  name?: string | null;
  domain: string;
  overlapScore?: number | null;
  estimatedTraffic?: number | null;
  domainAuthority?: number | null;
  commonKeywords?: number | null;
}

export interface SelectedCompetitorEntry {
  companyName: string;
  domain: string;
  linkedinCompanyUrl?: string | null;
  industry?: string | null;
  companyDescription?: string | null;
}

export interface SeoComparisonItem {
  label: string;
  targetValue: string | number | null;
  competitorAverage: string | number | null;
  unit?: string;
}

export interface KeywordInsightEntry {
  keyword: string;
  searchVolume?: number | null;
  difficulty?: number | null;
  intent?: string | null;
  targetRank?: number | null;
  topCompetitor?: string | null;
  topCompetitorRank?: number | null;
}

export interface ContentGapEntry {
  topic: string;
  opportunityLevel?: 'High' | 'Medium' | 'Low' | null;
  missingFromTarget?: boolean | null;
  competitorsCovering?: string[];
  suggestedFormat?: string | null;
}

export interface TechnicalSeoEntry {
  category: string;
  check: string;
  status: 'Pass' | 'Warning' | 'Fail' | 'Unknown';
  details?: string | null;
}

export interface RecommendationEntry {
  title: string;
  priority: 'High' | 'Medium' | 'Low';
  category: string;
  impact?: string | null;
  description: string;
}

export interface AnalysisCompanyScores {
  domain: string;
  companyName: string | null;
  overallScore: number | null;
  confidence: 'high' | 'medium' | 'low' | 'insufficient';
  availableDimensions: number;
  dimensions: Array<{ key: string; label: string; score: number | null; evidence: string }>;
}

export interface AnalysisChartSeries {
  key: string;
  title: string;
  explanation: string;
  unit: string;
  items: Array<{ domain: string; companyName: string | null; value: number | null }>;
}

export interface CompanyComparisonEntry {
  domain: string;
  companyName?: string | null;
  positioning?: string | null;
  strengths?: string[];
  weaknesses?: string[];
}

export interface AnalysisResults {
  executiveSummary?: string | null;
  companyComparison?: CompanyComparisonEntry[] | null;
  websiteAnalysis?: string | null;
  linkedinAnalysis?: string | null;
  opportunityAnalysis?: string[] | null;
  dataIntegrityLimitations?: string[] | null;
  providerStatusSummary?: Array<{ domain: string; seo: string; linkedin: string; website: string; errors?: string[] }> | null;
  targetSummary?: {
    title?: string | null;
    metaDescription?: string | null;
    domainAuthority?: number | null;
    organicKeywords?: number | null;
    estimatedMonthlyTraffic?: number | null;
    pagesIndexed?: number | null;
  } | null;
  seoComparison?: SeoComparisonItem[] | null;
  keywordInsights?: KeywordInsightEntry[] | null;
  contentGaps?: ContentGapEntry[] | null;
  technicalSeo?: TechnicalSeoEntry[] | null;
  recommendations?: RecommendationEntry[] | null;
  competitorsCount?: number | null;
  keywordsCount?: number | null;
  recommendationsCount?: number | null;
  competitiveScores?: { methodologyVersion: string; formula: string; companies: AnalysisCompanyScores[] } | null;
  chartData?: AnalysisChartSeries[] | null;
}

export interface IAnalysis extends Document {
  analysisId: string;
  idempotencyKey?: string | null;
  processedWebhookDigests?: string[];
  ownerId?: mongoose.Types.ObjectId | null;
  companyName?: string | null;
  domain: string | null;
  linkedinCompanyUrl?: string | null;
  industry?: string | null;
  companyDescription?: string | null;
  productsAndServices?: string | null;
  targetMarket?: string | null;
  targetAudience?: string | null;
  selectedCompetitors?: SelectedCompetitorEntry[];
  location?: string | null;
  locationCode?: number | null;
  languageCode: string;
  languageName: string;
  competitorLimit: number;
  keywordLimit: number;
  status: AnalysisWorkflowStatus;
  processingStage?: AnalysisProcessingStage;
  processingMessage?: string | null;
  stageUpdatedAt?: Date | null;
  workflowExecutionId?: string | null;
  competitors?: CompetitorEntry[] | null;
  providerResearch?: ProviderResearch | null;
  domainResolution?: ProviderResult | null;
  aiModel?: string | null;
  promptVersion?: string | null;
  hasPdfReport?: boolean;
  hasExcelReport?: boolean;
  results?: AnalysisResults | null;
  pdfReportUrl?: string | null;
  pdfReportData?: Buffer | null;
  excelReportData?: Buffer | null;
  excelReportUrl?: string | null;
  errorMessage?: string | null;
  completedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const CompetitorSchema = new Schema<CompetitorEntry>(
  {
    name: { type: String, default: null },
    domain: { type: String, required: true, trim: true },
    overlapScore: { type: Number, default: null },
    estimatedTraffic: { type: Number, default: null },
    domainAuthority: { type: Number, default: null },
    commonKeywords: { type: Number, default: null },
  },
  { _id: false },
);

const SelectedCompetitorSchema = new Schema<SelectedCompetitorEntry>(
  {
    companyName: { type: String, required: true, trim: true, maxlength: 160 },
    domain: { type: String, required: true, trim: true, lowercase: true, maxlength: 253 },
    linkedinCompanyUrl: { type: String, default: null, trim: true, maxlength: 500 },
    industry: { type: String, default: null, trim: true, maxlength: 160 },
    companyDescription: { type: String, default: null, trim: true, maxlength: 2000 },
  },
  { _id: false },
);

const AnalysisSchema = new Schema<IAnalysis>(
  {
    analysisId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    idempotencyKey: { type: String, default: null, maxlength: 128 },
    processedWebhookDigests: { type: [String], default: [] },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, default: null, index: true },
    companyName: {
      type: String,
      trim: true,
      maxlength: 160,
      default: null,
    },
    domain: {
      type: String,
      required: false,
      trim: true,
      lowercase: true,
      maxlength: 253,
      index: true,
      default: null,
    },
    linkedinCompanyUrl: { type: String, default: null, trim: true, maxlength: 500 },
    industry: { type: String, default: null, trim: true, maxlength: 160 },
    companyDescription: { type: String, default: null, trim: true, maxlength: 2000 },
    productsAndServices: { type: String, default: null, trim: true, maxlength: 2000 },
    targetMarket: { type: String, default: null, trim: true, maxlength: 300 },
    targetAudience: { type: String, default: null, trim: true, maxlength: 1000 },
    selectedCompetitors: { type: [SelectedCompetitorSchema], default: [] },
    location: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    locationCode: {
      type: Number,
      default: null,
    },
    languageCode: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      default: 'en',
    },
    languageName: {
      type: String,
      required: true,
      trim: true,
      default: 'English',
    },
    competitorLimit: {
      type: Number,
      required: true,
      min: [MIN_COMPETITOR_LIMIT, `Competitor limit must be at least ${MIN_COMPETITOR_LIMIT}`],
      max: [MAX_COMPETITOR_LIMIT, `Competitor limit cannot exceed ${MAX_COMPETITOR_LIMIT}`],
      default: 5,
    },
    keywordLimit: {
      type: Number,
      required: true,
      min: [5, 'Keyword limit must be at least 5'],
      max: [500, 'Keyword limit cannot exceed 500'],
      default: 50,
    },
    status: {
      type: String,
      enum: ['pending', 'running', 'completed', 'failed'],
      default: 'pending',
      index: true,
    },
    processingStage: { type: String, enum: ['queued', 'collecting_research', 'workbench_processing', 'completed', 'failed'], default: 'queued' },
    processingMessage: { type: String, default: 'Analysis is queued.' },
    stageUpdatedAt: { type: Date, default: () => new Date() },
    workflowExecutionId: {
      type: String,
      default: null,
    },
    competitors: {
      type: [CompetitorSchema],
      default: null,
    },
    providerResearch: { type: Schema.Types.Mixed, default: null },
    domainResolution: { type: Schema.Types.Mixed, default: null },
    aiModel: { type: String, default: null, maxlength: 120 },
    promptVersion: { type: String, default: null, maxlength: 120 },
    hasPdfReport: { type: Boolean, default: false },
    hasExcelReport: { type: Boolean, default: false },
    results: {
      type: Schema.Types.Mixed,
      default: null,
    },
    pdfReportUrl: {
      type: String,
      default: null,
    },
    pdfReportData: { type: Schema.Types.Buffer, default: null },
    excelReportData: { type: Schema.Types.Buffer, default: null },
    excelReportUrl: {
      type: String,
      default: null,
    },
    errorMessage: {
      type: String,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

AnalysisSchema.index({ createdAt: -1 });
AnalysisSchema.index({ status: 1, createdAt: -1 });
AnalysisSchema.index({ ownerId: 1, createdAt: -1 });
AnalysisSchema.index({ ownerId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });

export const AnalysisModel =
  mongoose.models.Analysis || mongoose.model<IAnalysis>('Analysis', AnalysisSchema);
