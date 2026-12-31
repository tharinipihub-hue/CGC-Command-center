import { NextFunction, Request, Response } from 'express';
import { HttpError } from '../../../shared/middleware/errorHandler';
import { ValidatedCreateAnalysisBody } from '../../../shared/middleware/validateRequest';
import { AnalysisWorkflowStatus, IAnalysis } from '../models/Analysis';
import { analysisService } from '../services/analysisService';
import { normalizeWorkbenchPayload, snsWorkbenchService } from '../integrations/snsWorkbenchService';
import { analysisInputSchema } from '../schemas/analysisSchemas';
import { success } from '../../../shared/utils/apiResponse';
import { AuthUser } from '../../authentication/services/authService';
import { analysisOwnerScope } from '../../authentication/services/permissionService';
import { createHash } from 'node:crypto';
import { reportArtifactRepository } from '../repositories/reportArtifactRepository';
import { getWorkbenchStatus } from '../integrations/snsWorkbenchService';

function ownerScope(user: AuthUser): string | string[] | undefined {
  return analysisOwnerScope(user.role, user.id, user.authSource);
}

function serializeAnalysisSummary(doc: IAnalysis) {
  const sourceStatus = (company: unknown) => {
    if (!company || typeof company !== 'object') return null;
    const entry = company as Record<string, unknown>;
    const source = (key: string) => {
      const value = entry[key];
      if (!value || typeof value !== 'object') return null;
      const provider = value as Record<string, unknown>;
      return { status: provider.status ?? 'SOURCE_MISSING', error: provider.error ?? null };
    };
    return { domain: entry.domain ?? null, seo: source('seo'), linkedin: source('linkedin'), website: source('website') };
  };
  const research = doc.providerResearch;
  const providerStatuses = research ? {
    target: sourceStatus(research.target),
    competitors: Array.isArray(research.competitors) ? research.competitors.map(sourceStatus) : [],
  } : null;
  return {
    analysisId: doc.analysisId,
    companyName: doc.companyName ?? null,
    domain: doc.domain,
    location: doc.location ?? null,
    locationCode: doc.locationCode ?? null,
    languageCode: doc.languageCode,
    languageName: doc.languageName,
    competitorLimit: doc.competitorLimit,
    selectedCompetitorsCount: doc.selectedCompetitors?.length ?? 0,
    keywordLimit: doc.keywordLimit,
    competitorsCount:
      doc.results?.competitorsCount ??
      (Array.isArray(doc.competitors) ? doc.competitors.length : null),
    keywordsCount:
      doc.results?.keywordsCount ??
      (Array.isArray(doc.results?.keywordInsights)
        ? doc.results.keywordInsights.length
        : null),
    recommendationsCount:
      doc.results?.recommendationsCount ??
      (Array.isArray(doc.results?.recommendations)
        ? doc.results.recommendations.length
        : null),
    status: doc.status,
    processingStage: doc.processingStage ?? null,
    processingMessage: doc.processingMessage ?? null,
    stageUpdatedAt: doc.stageUpdatedAt ?? null,
    workflowExecutionId: doc.workflowExecutionId ?? null,
    pdfReportUrl: null,
    hasPdfReport: Boolean(doc.hasPdfReport || doc.pdfReportData?.length),
    excelReportUrl: null,
    hasExcelReport: Boolean(doc.hasExcelReport || doc.excelReportData?.length),
    providerStatuses,
    hasSavedResearch: Boolean(doc.providerResearch),
    errorMessage: doc.errorMessage ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    completedAt: doc.completedAt ?? null,
  };
}

function serializeAnalysisDetail(doc: IAnalysis) {
  return {
    ...serializeAnalysisSummary(doc),
    linkedinCompanyUrl: doc.linkedinCompanyUrl ?? null,
    industry: doc.industry ?? null,
    companyDescription: doc.companyDescription ?? null,
    productsAndServices: doc.productsAndServices ?? null,
    targetMarket: doc.targetMarket ?? doc.location ?? null,
    targetAudience: doc.targetAudience ?? null,
    selectedCompetitors: doc.selectedCompetitors ?? [],
    domainResolution: doc.domainResolution ?? doc.providerResearch?.targetDomainResolution ?? null,
    competitors: doc.competitors ?? null,
    results: doc.results ?? null,
  };
}

function extractId(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? raw[0] || '' : raw || '';
}

export function extractWorkbenchCallbackAnalysisId(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const body = raw as Record<string, unknown>;
  const firstItem = Array.isArray(body.items) && body.items[0] && typeof body.items[0] === 'object' ? body.items[0] as Record<string, unknown> : {};
  const itemJson = firstItem.json && typeof firstItem.json === 'object' ? firstItem.json as Record<string, unknown> : {};
  const responseData = itemJson._responseData && typeof itemJson._responseData === 'object' ? itemJson._responseData as Record<string, unknown> : {};
  const resultData = body.result && typeof body.result === 'object' ? body.result as Record<string, unknown> : {};
  const nestedData = body.data && typeof body.data === 'object' ? body.data as Record<string, unknown> : {};
  return [body.analysis_id, body.analysisId, responseData.analysis_id, responseData.analysisId, resultData.analysis_id, resultData.analysisId, nestedData.analysis_id, nestedData.analysisId]
    .find((value): value is string => typeof value === 'string' && value.length > 0) ?? null;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

export const analysisController = {
  async getWorkbenchStatus(_req: Request, res: Response): Promise<void> {
    success(res, getWorkbenchStatus(), 'SCI Workbench status loaded.');
  },

  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const parsed = analysisInputSchema.safeParse(res.locals.validatedAnalysis);
      if (!parsed.success) {
        next(new HttpError(400, 'Invalid analysis input.', 'analysis'));
        return;
      }
      const payload = parsed.data as ValidatedCreateAnalysisBody;
      const created = await analysisService.createAndDispatch(payload, req.authUser!.id, res.locals.idempotencyKey as string | undefined);

      if (created.status === 'failed') {
        next(new HttpError(503, created.errorMessage ?? 'Analysis was saved, but could not be queued.'));
        return;
      }
      success(res, {
        analysisId: created.analysisId,
        status: created.status,
        domain: created.domain,
        companyName: created.companyName ?? null,
        createdAt: created.createdAt,
      }, 'Analysis queued successfully.', 202);
    } catch (error) {
      next(error);
    }
  },

  async recoverFromSavedResearch(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const analysisId = extractId(req.params.id);
      const existing = await analysisService.findById(analysisId, ownerScope(req.authUser!));
      if (!existing) {
        next(new HttpError(404, 'Analysis not found.'));
        return;
      }
      if (existing.status !== 'failed') {
        next(new HttpError(409, 'Only failed analyses can be recovered from saved research.'));
        return;
      }
      if (!existing.providerResearch) {
        next(new HttpError(409, 'This analysis has no saved provider research. Start a new analysis to collect data.'));
        return;
      }
      const queued = await analysisService.requeueWithSavedResearch(analysisId, ownerScope(req.authUser!));
      if (!queued) {
        next(new HttpError(409, 'The analysis changed before saved-research recovery could be queued.'));
        return;
      }
      success(res, { analysisId, status: 'pending', processingMessage: 'Queued saved research for SNS Workbench analysis and report generation; research providers will not be called again.' }, 'Saved-research recovery queued.', 202);
    } catch (error) { next(error); }
  },

  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { page, pageSize, status, search, sortBy, sortOrder } = res.locals.validatedAnalysisQuery as {
        page: number; pageSize: number; status: AnalysisWorkflowStatus | 'all'; search: string;
        sortBy: 'companyName' | 'domain' | 'status' | 'createdAt'; sortOrder: 'asc' | 'desc';
      };

      const result = await analysisService.listAnalyses({
        page,
        pageSize,
        status,
        search,
        sortBy,
        sortOrder,
        ownerId: ownerScope(req.authUser!),
      });

      success(res, {
        items: result.items.map(serializeAnalysisSummary),
        total: result.total,
        page: result.page,
        pageSize: result.pageSize,
        totalPages: result.totalPages,
      }, 'Analysis history loaded.');
    } catch (error) {
      next(error);
    }
  },

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const analysis = await analysisService.findById(extractId(req.params.id), ownerScope(req.authUser!));
      if (!analysis) {
        next(new HttpError(404, 'Analysis not found.'));
        return;
      }
      success(res, serializeAnalysisDetail(analysis), 'Analysis loaded.');
    } catch (error) {
      next(error);
    }
  },

  async deleteAnalysis(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await analysisService.deleteAnalysis(extractId(req.params.id), ownerScope(req.authUser!));
      if (result === 'not_found') {
        next(new HttpError(404, 'Analysis not found.'));
        return;
      }
      if (result === 'in_progress') {
        next(new HttpError(409, 'A pending or running analysis cannot be deleted. Wait for it to finish first.'));
        return;
      }
      success(res, { deleted: true }, 'Analysis deleted.');
    } catch (error) {
      next(error);
    }
  },

  async deleteAnalyses(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const analysisIds = req.body?.analysisIds;
      if (!Array.isArray(analysisIds) || analysisIds.length < 1 || analysisIds.length > 100
        || analysisIds.some((id: unknown) => typeof id !== 'string' || id.length > 100)
        || new Set(analysisIds).size !== analysisIds.length) {
        next(new HttpError(400, 'Provide 1 to 100 unique analysis IDs to delete.'));
        return;
      }
      const outcome = await analysisService.deleteAnalyses(analysisIds as string[], ownerScope(req.authUser!));
      success(res, outcome, 'Bulk analysis deletion processed.');
    } catch (error) {
      next(error);
    }
  },

  async getStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const analysis = await analysisService.findById(extractId(req.params.id), ownerScope(req.authUser!));
      if (!analysis) {
        next(new HttpError(404, 'Analysis not found.'));
        return;
      }
      success(res, {
        analysisId: analysis.analysisId,
        status: analysis.status,
        processingStage: analysis.processingStage ?? null,
        processingMessage: analysis.processingMessage ?? null,
        stageUpdatedAt: analysis.stageUpdatedAt ?? null,
        workflowExecutionId: analysis.workflowExecutionId ?? null,
        errorMessage: analysis.errorMessage ?? null,
        updatedAt: analysis.updatedAt,
        completedAt: analysis.completedAt ?? null,
      }, 'Analysis status loaded.');
    } catch (error) {
      next(error);
    }
  },

  async getPdf(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const analysis = await analysisService.findById(extractId(req.params.id), ownerScope(req.authUser!));
      if (!analysis) {
        next(new HttpError(404, 'Analysis not found.'));
        return;
      }
      const artifact = await reportArtifactRepository.find(analysis.analysisId, 'pdf');
      const data = artifact?.data?.length ? artifact.data : analysis.pdfReportData;
      if (!data?.length) {
        next(new HttpError(404, 'No PDF report is available for this analysis.'));
        return;
      }
      res
        .status(200)
        .type('application/pdf')
        .set('Content-Disposition', `inline; filename="competitor-report-${analysis.analysisId}.pdf"`)
        .set('Cache-Control', 'private, no-store')
        .send(data);
    } catch (error) {
      next(error);
    }
  },

  async getExcel(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const analysis = await analysisService.findById(extractId(req.params.id), ownerScope(req.authUser!));
      if (!analysis) {
        next(new HttpError(404, 'Analysis not found.'));
        return;
      }
      const artifact = await reportArtifactRepository.find(analysis.analysisId, 'xlsx');
      const data = artifact?.data?.length ? artifact.data : analysis.excelReportData;
      if (!data?.length) {
        next(new HttpError(404, 'No Excel report is available for this analysis.'));
        return;
      }
      res
        .status(200)
        .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        .set('Content-Disposition', `attachment; filename="competitor-report-${analysis.analysisId}.xlsx"`)
        .set('Cache-Control', 'private, no-store')
        .send(data);
    } catch (error) {
      next(error);
    }
  },

  async getReports(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const analysis = await analysisService.findById(extractId(req.params.id), ownerScope(req.authUser!));
      if (!analysis) {
        next(new HttpError(404, 'Analysis not found.'));
        return;
      }
      success(res, {
        analysisId: analysis.analysisId,
        companyName: analysis.companyName ?? null,
        domain: analysis.domain,
        status: analysis.status,
        reportDate: analysis.completedAt ?? analysis.updatedAt,
        pdfReportUrl: null,
        hasPdfReport: Boolean(analysis.hasPdfReport || analysis.pdfReportData?.length),
        hasExcelReport: Boolean(analysis.hasExcelReport || analysis.excelReportData?.length),
        excelReportUrl: null,
      }, 'Report links loaded.');
    } catch (error) {
      next(error);
    }
  },

  async handleWebhookCallback(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const analysisId = extractId(req.params.id);
      const body = req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {};
      const suppliedAnalysisId = extractWorkbenchCallbackAnalysisId(req.body);
      if (!suppliedAnalysisId) {
        next(new HttpError(400, 'Workbench callback must include the analysis ID associated with this callback URL.'));
        return;
      }
      if (suppliedAnalysisId && suppliedAnalysisId !== analysisId) {
        next(new HttpError(409, 'Workbench callback analysis ID does not match the callback URL.'));
        return;
      }
      const fingerprint = createHash('sha256').update(canonicalJson(req.body)).digest('hex');
      if (await analysisService.hasProcessedWorkbenchCallback(analysisId, fingerprint)) {
        success(res, { analysisId, status: 'already_processed', updatedAt: null, duplicate: true }, 'Duplicate webhook callback ignored.');
        return;
      }
      const normalized = await snsWorkbenchService.verifyReportArtifacts(normalizeWorkbenchPayload(req.body));
      if (normalized.status === 'completed' && !snsWorkbenchService.hasRequiredReports(normalized)) {
        next(new HttpError(422, 'Workbench completion requires valid PDF and Excel report artifacts.'));
        return;
      }
      const outcome = await analysisService.applyWorkbenchCallback(
        analysisId,
        normalized,
        fingerprint,
      );

      if (!outcome.analysis && !outcome.duplicate) {
        next(new HttpError(404, 'Analysis not found.'));
        return;
      }

      success(res, {
        analysisId: outcome.analysis?.analysisId ?? extractId(req.params.id),
        status: outcome.analysis?.status ?? 'already_processed',
        updatedAt: outcome.analysis?.updatedAt ?? null,
        duplicate: outcome.duplicate,
      }, outcome.duplicate ? 'Duplicate webhook callback ignored.' : 'Webhook callback received.');
    } catch (error) {
      next(error);
    }
  },
};
