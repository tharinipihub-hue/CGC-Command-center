import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { AnalysisModel, AnalysisResults, AnalysisWorkflowStatus, IAnalysis, SeoComparisonItem } from '../models/Analysis';
import { SelectedCompetitorEntry } from '../models/Analysis';
import { analysisRepository } from '../repositories/analysisRepository';
import { escapeRegex } from '../../../shared/utils/domainValidator';
import { analysisJobRepository } from '../repositories/analysisJobRepository';
import { NormalizedWorkbenchResponse, WorkbenchRequestPayload } from '../integrations/snsWorkbenchService';
import type { ProviderResearch } from '../integrations/providerResearchService';
import { reportArtifactRepository } from '../repositories/reportArtifactRepository';
import { env } from '../../../shared/config/env';

export interface CreateAnalysisInput {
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
}

export interface ListAnalysesParams {
  page: number;
  pageSize: number;
  status?: AnalysisWorkflowStatus | 'all';
  search?: string;
  sortBy?: 'createdAt' | 'companyName' | 'domain' | 'status';
  sortOrder?: 'asc' | 'desc';
  ownerId?: AnalysisOwnerScope;
}

type AnalysisOwnerScope = string | string[];

export function isDuplicateWorkbenchCallback(status: AnalysisWorkflowStatus, processedDigests: string[] | undefined, digest: string): boolean {
  return status === 'completed' || Boolean(processedDigests?.includes(digest));
}

function ownerFilter(ownerId?: AnalysisOwnerScope): Record<string, unknown> {
  if (!ownerId) return {};
  const ids = (Array.isArray(ownerId) ? ownerId : [ownerId]).map((id) => new mongoose.Types.ObjectId(id));
  return { ownerId: ids.length === 1 ? ids[0] : { $in: ids } };
}

export interface DashboardStatsPayload {
  totalAnalyses: number;
  companiesTracked: number;
  companiesCompared: number;
  reportsGenerated: number;
  lastAnalysisAt: Date | null;
  completedCount: number;
  runningCount: number;
  failedCount: number;
  pendingCount: number;
  totalKeywordsIdentified: number | null;
  totalCompetitorsAnalyzed: number | null;
  recommendationsGenerated: number | null;
  comparisons: {
    totalDeltaPercent: number | null;
    completedDeltaPercent: number | null;
    failedDeltaPercent: number | null;
  };
}

export function toWorkbenchRequestPayload(doc: IAnalysis, providerResearch?: ProviderResearch): WorkbenchRequestPayload {
  const callbackUrl = env.publicBackendUrl
    ? `${env.publicBackendUrl}/api/v1/analyses/${encodeURIComponent(doc.analysisId)}/webhook`
    : undefined;
  return {
    analysis_id: doc.analysisId,
    idempotency_key: doc.idempotencyKey || `sci-${doc.analysisId}`,
    callback: { analysis_id: doc.analysisId, ...(callbackUrl ? { url: callbackUrl } : {}) },
    target_domain: doc.domain ?? '',
    company_context: {
      company_name: doc.companyName ?? null,
      industry: doc.industry ?? null,
      description: doc.companyDescription ?? null,
      products_and_services: doc.productsAndServices ?? null,
      target_market: doc.targetMarket ?? doc.location ?? null,
      target_audience: doc.targetAudience ?? null,
    },
    linkedin_url: doc.linkedinCompanyUrl || undefined,
    location_code: doc.locationCode ?? 2840,
    language_code: doc.languageCode,
    keyword_limit: doc.keywordLimit,
    competitors: doc.selectedCompetitors?.map((competitor) => ({
      domain: competitor.domain,
      linkedin_url: competitor.linkedinCompanyUrl || undefined,
      company_name: competitor.companyName,
      industry: competitor.industry ?? null,
      description: competitor.companyDescription ?? null,
    })) ?? [],
    ...(providerResearch ? { source_research: providerResearch } : {}),
  };
}

function computeDeltaPercent(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export class AnalysisService {
  async createAndDispatch(input: CreateAnalysisInput, ownerId: string, idempotencyKey?: string): Promise<IAnalysis> {
    if (idempotencyKey) {
      const prior = await AnalysisModel.findOne({ ownerId: new mongoose.Types.ObjectId(ownerId), idempotencyKey }).exec();
      if (prior) {
        await analysisJobRepository.enqueue(prior.analysisId);
        return prior;
      }
    }
    const analysisId = crypto.randomUUID();

    let doc: IAnalysis;
    try {
      doc = await analysisRepository.create({
      analysisId,
      idempotencyKey: idempotencyKey ?? null,
      ownerId: new mongoose.Types.ObjectId(ownerId),
      companyName: input.companyName?.trim() || null,
      domain: input.domain,
      linkedinCompanyUrl: input.linkedinCompanyUrl ?? null,
      industry: input.industry ?? null,
      companyDescription: input.companyDescription ?? null,
      productsAndServices: input.productsAndServices ?? null,
      targetMarket: input.targetMarket ?? input.location ?? null,
      targetAudience: input.targetAudience ?? null,
      selectedCompetitors: input.selectedCompetitors ?? [],
      location: input.location?.trim() || null,
      locationCode: input.locationCode ?? null,
      languageCode: input.languageCode || 'en',
      languageName: input.languageName || 'English',
      competitorLimit: input.competitorLimit,
      keywordLimit: input.keywordLimit,
      status: 'pending',
      processingStage: 'queued',
      processingMessage: 'Analysis is queued.',
      stageUpdatedAt: new Date(),
      });
    } catch (error) {
      if (idempotencyKey && typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
        const prior = await AnalysisModel.findOne({ ownerId: new mongoose.Types.ObjectId(ownerId), idempotencyKey }).exec();
        if (prior) {
          await analysisJobRepository.enqueue(prior.analysisId);
          return prior;
        }
      }
      throw error;
    }

    try {
      await analysisJobRepository.enqueue(analysisId);
    } catch (error) {
      console.error('[Analysis Queue] Could not persist dispatch job:', error instanceof Error ? error.name : 'UnknownError');
      const errorMessage = 'Analysis was saved, but its dispatch job could not be queued. Contact an administrator before retrying.';
      await AnalysisModel.updateOne({ analysisId }, { $set: { status: 'failed', errorMessage } }).exec();
      doc.status = 'failed';
      doc.errorMessage = errorMessage;
    }

    return doc;
  }

  async applyWorkbenchResult(
    analysisId: string,
    normalized: NormalizedWorkbenchResponse,
  ): Promise<IAnalysis | null> {
    await this.persistReportArtifacts(analysisId, normalized);
    const updateFields = this.workbenchUpdateFields(normalized);

    return analysisRepository.updateByAnalysisId(analysisId, updateFields);
  }

  async saveProviderResearch(analysisId: string, providerResearch: ProviderResearch): Promise<void> {
    await AnalysisModel.updateOne({ analysisId }, { $set: { providerResearch } }).exec();
  }

  async saveResolvedDomain(analysisId: string, domain: string | null, resolution: ProviderResearch['targetDomainResolution']): Promise<void> {
    await AnalysisModel.updateOne({ analysisId }, { $set: { ...(domain ? { domain } : {}), domainResolution: resolution } }).exec();
  }

  async saveDiscoveredCompetitors(analysisId: string, competitors: Array<{ companyName: string; domain: string }>): Promise<void> {
    const selectedCompetitors = competitors.map(({ companyName, domain }) => ({ companyName, domain }));
    await AnalysisModel.updateOne({ analysisId }, { $set: { selectedCompetitors, competitorLimit: Math.max(1, selectedCompetitors.length) } }).exec();
  }

  async saveAnalysisReport(analysisId: string, results: AnalysisResults, model: string, promptVersion: string): Promise<void> {
    await AnalysisModel.updateOne({ analysisId }, { $set: { results, aiModel: model, promptVersion } }).exec();
  }

  async requeueWithSavedResearch(analysisId: string, ownerId?: AnalysisOwnerScope): Promise<boolean> {
    const updated = await AnalysisModel.updateOne(
      { analysisId, status: 'failed', providerResearch: { $ne: null }, ...ownerFilter(ownerId) },
      { $set: { status: 'pending', processingStage: 'queued', processingMessage: 'Queued saved research for SNS Workbench; no providers will be called again.', stageUpdatedAt: new Date(), errorMessage: null } },
    ).exec();
    if (!updated.modifiedCount) return false;
    try {
      await analysisJobRepository.queueSavedResearchRecovery(analysisId);
      return true;
    } catch (error) {
      await AnalysisModel.updateOne(
        { analysisId, status: 'pending', ...ownerFilter(ownerId) },
        { $set: { status: 'failed', processingStage: 'failed', processingMessage: 'Saved research is intact, but the SNS Workbench recovery job could not be queued.', stageUpdatedAt: new Date(), errorMessage: 'Could not queue saved-research recovery. No external research providers were called.' } },
      ).exec();
      throw error;
    }
  }

  async applyWorkbenchCallback(
    analysisId: string,
    normalized: NormalizedWorkbenchResponse,
    digest: string,
  ): Promise<{ analysis: IAnalysis | null; duplicate: boolean }> {
    const current = await AnalysisModel.findOne({ analysisId }).select({ status: 1, processedWebhookDigests: 1 }).exec();
    if (!current) return { analysis: null, duplicate: false };
    if (isDuplicateWorkbenchCallback(current.status, current.processedWebhookDigests, digest)) return { analysis: null, duplicate: true };
    await this.persistReportArtifacts(analysisId, normalized);
    const updated = await AnalysisModel.findOneAndUpdate(
      { analysisId, status: { $ne: 'completed' }, processedWebhookDigests: { $ne: digest } },
      { $set: this.workbenchUpdateFields(normalized), $addToSet: { processedWebhookDigests: digest } },
      { new: true },
    ).exec();
    if (updated) {
      if (normalized.status === 'completed') {
        await analysisJobRepository.completeByAnalysisId(analysisId, 'completed');
      } else if (normalized.status === 'failed') {
        await analysisJobRepository.completeByAnalysisId(analysisId, 'failed', normalized.errorMessage);
      } else {
        await analysisJobRepository.awaitCallback(analysisId);
      }
      return { analysis: updated, duplicate: false };
    }
    const exists = await AnalysisModel.exists({ analysisId }).exec();
    return { analysis: null, duplicate: Boolean(exists) };
  }

  async hasProcessedWorkbenchCallback(analysisId: string, digest: string): Promise<boolean> {
    const current = await AnalysisModel.findOne({ analysisId }).select({ status: 1, processedWebhookDigests: 1 }).exec();
    return Boolean(current && isDuplicateWorkbenchCallback(current.status, current.processedWebhookDigests, digest));
  }

  private workbenchUpdateFields(normalized: NormalizedWorkbenchResponse): Record<string, unknown> {
    const updateFields: Record<string, unknown> = {
      status: normalized.status,
      errorMessage: normalized.errorMessage,
      processingStage: normalized.status === 'completed' ? 'completed' : normalized.status === 'failed' ? 'failed' : 'workbench_processing',
      processingMessage: normalized.status === 'completed' ? 'SNS Workbench analysis and reports are ready.' : normalized.status === 'failed' ? normalized.errorMessage : 'SNS Workbench is processing the analysis and reports.',
      stageUpdatedAt: new Date(),
    };

    if (normalized.workflowExecutionId) {
      updateFields.workflowExecutionId = normalized.workflowExecutionId;
    }
    if (normalized.competitors !== null) {
      updateFields.competitors = normalized.competitors;
    }
    if (normalized.results !== null) {
      updateFields.results = normalized.results;
    }
    if (normalized.pdfReportUrl !== null) {
      updateFields.pdfReportUrl = normalized.pdfReportUrl;
    }
    if (normalized.pdfReportData !== null) {
      updateFields.hasPdfReport = true;
    }
    if (normalized.excelReportData !== null) {
      updateFields.hasExcelReport = true;
    }
    if (normalized.excelReportUrl !== null) {
      updateFields.excelReportUrl = normalized.excelReportUrl;
    }
    if (normalized.status === 'completed') {
      updateFields.completedAt = normalized.completedAt ?? new Date();
    }
    return updateFields;
  }

  private async persistReportArtifacts(analysisId: string, normalized: NormalizedWorkbenchResponse): Promise<void> {
    const writes: Promise<unknown>[] = [];
    if (normalized.pdfReportData) writes.push(reportArtifactRepository.store(analysisId, 'pdf', normalized.pdfReportData));
    if (normalized.excelReportData) writes.push(reportArtifactRepository.store(analysisId, 'xlsx', normalized.excelReportData));
    await Promise.all(writes);
  }

  async listAnalyses(params: ListAnalysesParams): Promise<{
    items: IAnalysis[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
  }> {
    const filter: Record<string, unknown> = {};
    Object.assign(filter, ownerFilter(params.ownerId));

    if (params.status && params.status !== 'all') {
      filter.status = params.status;
    }

    const search = (params.search || '').trim();
    if (search) {
      const regex = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ companyName: regex }, { domain: regex }];
    }

    const sortField = params.sortBy || 'createdAt';
    const sortDir = params.sortOrder === 'asc' ? 1 : -1;

    const page = Math.max(1, params.page);
    const pageSize = Math.max(1, Math.min(100, params.pageSize));
    const skip = (page - 1) * pageSize;

    const [items, total] = await Promise.all([
      AnalysisModel.find(filter)
        .sort({ [sortField]: sortDir })
        .skip(skip)
        .limit(pageSize)
        .exec(),
      AnalysisModel.countDocuments(filter).exec(),
    ]);

    return {
      items,
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  async findById(id: string, ownerId?: AnalysisOwnerScope): Promise<IAnalysis | null> {
    const scopedOwnerFilter = ownerFilter(ownerId);
    const byAnalysisId = await AnalysisModel.findOne({ analysisId: id, ...scopedOwnerFilter }).exec();
    if (byAnalysisId) return byAnalysisId;

    if (/^[a-fA-F0-9]{24}$/.test(id)) {
      return AnalysisModel.findOne({ _id: id, ...scopedOwnerFilter }).exec();
    }
    return null;
  }

  async deleteAnalysis(analysisId: string, ownerId?: AnalysisOwnerScope): Promise<'deleted' | 'not_found' | 'in_progress'> {
    const deleted = await analysisRepository.deleteByAnalysisId(analysisId, ownerFilter(ownerId));
    if (!deleted) {
      const current = await AnalysisModel.findOne({ analysisId, ...ownerFilter(ownerId) }).select({ status: 1 }).exec();
      return current && ['pending', 'running'].includes(current.status) ? 'in_progress' : 'not_found';
    }
    await Promise.all([
      analysisJobRepository.deleteByAnalysisId(analysisId),
      reportArtifactRepository.deleteByAnalysisId(analysisId),
    ]);
    return 'deleted';
  }

  async deleteAnalyses(analysisIds: string[], ownerId?: AnalysisOwnerScope) {
    const deletedIds: string[] = [];
    const inProgressIds: string[] = [];
    const notFoundIds: string[] = [];
    for (const analysisId of [...new Set(analysisIds)]) {
      const result = await this.deleteAnalysis(analysisId, ownerId);
      if (result === 'deleted') deletedIds.push(analysisId);
      else if (result === 'in_progress') inProgressIds.push(analysisId);
      else notFoundIds.push(analysisId);
    }
    return { deletedIds, inProgressIds, notFoundIds };
  }

  async getDashboardStats(ownerId?: AnalysisOwnerScope): Promise<DashboardStatsPayload> {
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    const scopedOwnerFilter = ownerFilter(ownerId);
    const ownerMatch = ownerId ? { $match: scopedOwnerFilter } : null;
    const [statusCounts, periodCounts, insightAgg, companyDomains, reportCounts, lastAnalysis, selectedCompetitorTotal] = await Promise.all([
      AnalysisModel.aggregate<{ _id: AnalysisWorkflowStatus; count: number }>([
        ...(ownerMatch ? [ownerMatch] : []),
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]).exec(),
      AnalysisModel.aggregate<{
        recentTotal: number;
        prevTotal: number;
        recentCompleted: number;
        prevCompleted: number;
        recentFailed: number;
        prevFailed: number;
      }>([
        ...(ownerMatch ? [ownerMatch] : []),
        {
          $group: {
            _id: null,
            recentTotal: {
              $sum: { $cond: [{ $gte: ['$createdAt', sevenDaysAgo] }, 1, 0] },
            },
            prevTotal: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $gte: ['$createdAt', fourteenDaysAgo] },
                      { $lt: ['$createdAt', sevenDaysAgo] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            recentCompleted: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$status', 'completed'] },
                      { $gte: ['$createdAt', sevenDaysAgo] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            prevCompleted: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$status', 'completed'] },
                      { $gte: ['$createdAt', fourteenDaysAgo] },
                      { $lt: ['$createdAt', sevenDaysAgo] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            recentFailed: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$status', 'failed'] },
                      { $gte: ['$createdAt', sevenDaysAgo] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            prevFailed: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $eq: ['$status', 'failed'] },
                      { $gte: ['$createdAt', fourteenDaysAgo] },
                      { $lt: ['$createdAt', sevenDaysAgo] },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]).exec(),
      AnalysisModel.aggregate<{
        keywordsSum: number;
        competitorsSum: number;
        recommendationsSum: number;
        docsWithKeywords: number;
        docsWithCompetitors: number;
        docsWithRecommendations: number;
      }>([
        ...(ownerMatch ? [ownerMatch] : []),
        {
          $project: {
            kwCount: {
              $ifNull: [
                '$results.keywordsCount',
                {
                  $cond: [
                    { $isArray: '$results.keywordInsights' },
                    { $size: '$results.keywordInsights' },
                    null,
                  ],
                },
              ],
            },
            compCount: {
              $ifNull: [
                '$results.competitorsCount',
                {
                  $cond: [
                    { $isArray: '$competitors' },
                    { $size: '$competitors' },
                    null,
                  ],
                },
              ],
            },
            recCount: {
              $ifNull: [
                '$results.recommendationsCount',
                {
                  $cond: [
                    { $isArray: '$results.recommendations' },
                    { $size: '$results.recommendations' },
                    null,
                  ],
                },
              ],
            },
          },
        },
        {
          $group: {
            _id: null,
            keywordsSum: { $sum: { $ifNull: ['$kwCount', 0] } },
            competitorsSum: { $sum: { $ifNull: ['$compCount', 0] } },
            recommendationsSum: { $sum: { $ifNull: ['$recCount', 0] } },
            docsWithKeywords: { $sum: { $cond: [{ $ne: ['$kwCount', null] }, 1, 0] } },
            docsWithCompetitors: {
              $sum: { $cond: [{ $ne: ['$compCount', null] }, 1, 0] },
            },
            docsWithRecommendations: {
              $sum: { $cond: [{ $ne: ['$recCount', null] }, 1, 0] },
            },
          },
        },
      ]).exec(),
      AnalysisModel.distinct('domain', scopedOwnerFilter).exec(),
      AnalysisModel.aggregate<{ pdfCount: number; excelCount: number }>([
        ...(ownerMatch ? [ownerMatch] : []),
        { $group: { _id: null,
          pdfCount: { $sum: { $cond: [{ $or: [
            { $eq: ['$hasPdfReport', true] },
            { $ne: ['$pdfReportData', null] },
          ] }, 1, 0] } },
          excelCount: { $sum: { $cond: [{ $or: [
            { $eq: ['$hasExcelReport', true] },
            { $ne: ['$excelReportData', null] },
          ] }, 1, 0] } },
        } },
      ]).exec(),
      AnalysisModel.findOne(scopedOwnerFilter).sort({ createdAt: -1 }).select({ createdAt: 1 }).exec(),
      AnalysisModel.aggregate<{ count: number }>([
        ...(ownerMatch ? [ownerMatch] : []),
        { $project: { count: { $size: { $ifNull: ['$selectedCompetitors', []] } } } },
        { $group: { _id: null, count: { $sum: '$count' } } },
      ]).exec(),
    ]);

    const map = new Map<AnalysisWorkflowStatus, number>();
    for (const row of statusCounts) {
      map.set(row._id, row.count);
    }

    const completedCount = map.get('completed') ?? 0;
    const runningCount = (map.get('running') ?? 0) + (map.get('pending') ?? 0);
    const pendingCount = map.get('pending') ?? 0;
    const failedCount = map.get('failed') ?? 0;
    const totalAnalyses = completedCount + runningCount + failedCount;

    const period = periodCounts[0];
    const insight = insightAgg[0];

    return {
      totalAnalyses,
      companiesTracked: companyDomains.length,
      companiesCompared: totalAnalyses + (selectedCompetitorTotal[0]?.count ?? 0),
      reportsGenerated: (reportCounts[0]?.pdfCount ?? 0) + (reportCounts[0]?.excelCount ?? 0),
      lastAnalysisAt: lastAnalysis?.createdAt ?? null,
      completedCount,
      runningCount,
      failedCount,
      pendingCount,
      totalKeywordsIdentified:
        insight && insight.docsWithKeywords > 0 ? insight.keywordsSum : null,
      totalCompetitorsAnalyzed:
        insight && insight.docsWithCompetitors > 0 ? insight.competitorsSum : null,
      recommendationsGenerated:
        insight && insight.docsWithRecommendations > 0
          ? insight.recommendationsSum
          : null,
      comparisons: {
        totalDeltaPercent: period
          ? computeDeltaPercent(period.recentTotal, period.prevTotal)
          : null,
        completedDeltaPercent: period
          ? computeDeltaPercent(period.recentCompleted, period.prevCompleted)
          : null,
        failedDeltaPercent: period
          ? computeDeltaPercent(period.recentFailed, period.prevFailed)
          : null,
      },
    };
  }

  async getDashboardOverview(ownerId?: AnalysisOwnerScope): Promise<{
    stats: DashboardStatsPayload;
    recentAnalyses: IAnalysis[];
    performance: { analysisId: string; domain: string; companyName: string | null; createdAt: Date; metrics: NonNullable<IAnalysis['results']>['seoComparison'] } | null;
  }> {
    const filter = ownerFilter(ownerId);
    const [stats, recent, comparison] = await Promise.all([
      this.getDashboardStats(ownerId),
      this.listAnalyses({ page: 1, pageSize: 6, sortBy: 'createdAt', sortOrder: 'desc', ownerId }),
      AnalysisModel.findOne({ ...filter, status: 'completed', 'results.seoComparison.0': { $exists: true } })
        .select({ analysisId: 1, domain: 1, companyName: 1, createdAt: 1, 'results.seoComparison': 1 })
        .sort({ createdAt: -1 }).exec(),
    ]);
    const metrics: SeoComparisonItem[] = comparison?.results?.seoComparison?.filter((metric: SeoComparisonItem) =>
      typeof metric?.label === 'string' &&
      (typeof metric.targetValue === 'number' || typeof metric.competitorAverage === 'number'),
    ) ?? [];
    return {
      stats,
      recentAnalyses: recent.items,
      performance: comparison && metrics.length > 0 ? {
        analysisId: comparison.analysisId,
        domain: comparison.domain,
        companyName: comparison.companyName ?? null,
        createdAt: comparison.createdAt,
        metrics,
      } : null,
    };
  }
}

export const analysisService = new AnalysisService();
