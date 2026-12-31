import { createHash } from 'node:crypto';
import { env } from '../../../shared/config/env';
import { isDatabaseReady } from '../../../shared/config/database';
import { AnalysisModel } from '../models/Analysis';
import { analysisJobRepository } from '../repositories/analysisJobRepository';
import { analysisRepository } from '../repositories/analysisRepository';
import { analysisService, toWorkbenchRequestPayload } from './analysisService';
import { collectProviderResearch, resolveCompanyDomain } from '../integrations/providerResearchService';
import { compressResearchPayloadForWorkbench } from '../integrations/researchPayloadCompression';
import { snsWorkbenchService, WorkbenchRequestError } from '../integrations/snsWorkbenchService';
import type { ProviderResearch } from '../integrations/providerResearchService';

const MAX_ATTEMPTS = 3;
const BASE_RETRY_DELAY_MS = 5_000;
const MAX_RETRY_DELAY_MS = 5 * 60_000;
const POLL_INTERVAL_MS = 1_000;
const CALLBACK_TIMEOUT_MS = 30 * 60_000;
const ANALYSIS_LEASE_MS = 20 * 60_000;
let started = false;
let busy = false;

export function retryDelayForAttempt(attempt: number): number {
  return Math.min(BASE_RETRY_DELAY_MS * (2 ** Math.max(0, attempt - 1)), MAX_RETRY_DELAY_MS);
}

export function workbenchDispatchDisposition(status: 'pending' | 'running' | 'completed' | 'failed', hasVerifiedReports: boolean): 'failed' | 'completed' | 'awaiting_callback' {
  if (status === 'failed') return 'failed';
  if (status === 'completed' && hasVerifiedReports) return 'completed';
  return 'awaiting_callback';
}

async function processOne(): Promise<void> {
  const now = new Date();
  // A Workbench acknowledgement is not completion. The callback owns the final state.
  const staleBefore = new Date(now.getTime() - CALLBACK_TIMEOUT_MS);
  const timedOutCallbacks = await analysisJobRepository.failTimedOutCallbacks(staleBefore);
  if (timedOutCallbacks.length) await AnalysisModel.updateMany(
    { analysisId: { $in: timedOutCallbacks }, status: { $in: ['pending', 'running'] } },
    { $set: { status: 'failed', errorMessage: 'SNS Workbench did not return a final result with verified PDF and Excel reports within 30 minutes.' } },
  ).exec();

  const expiredAnalysisIds = await analysisJobRepository.failExpiredLeases(now);
  if (expiredAnalysisIds.length) {
    await Promise.all(expiredAnalysisIds.map((analysisId) => AnalysisModel.updateOne(
      { analysisId, status: { $in: ['pending', 'running'] } },
      { $set: { status: 'failed', errorMessage: 'The backend worker stopped while the Workbench request was in flight. It was not retried to avoid duplicate execution.' } },
    ).exec()));
  }

  const job = await analysisJobRepository.claim(now, new Date(now.getTime() + Math.max(env.snsWorkbench.timeoutMs, ANALYSIS_LEASE_MS)));
  if (!job) return;
  const analysis = await analysisRepository.findByAnalysisId(job.analysisId);
  if (!analysis) {
    await analysisJobRepository.complete(job, 'failed', 'The analysis record no longer exists.');
    return;
  }

  try {
    const workbenchStatus = snsWorkbenchService.getConnectionStatus();
    if (workbenchStatus.state !== 'configured') throw new Error(workbenchStatus.message);
    const usingSavedResearch = Boolean(analysis.providerResearch);
    await AnalysisModel.updateOne({ analysisId: analysis.analysisId }, { $set: { status: 'running', processingStage: usingSavedResearch ? 'workbench_processing' : 'collecting_research', processingMessage: usingSavedResearch ? 'Preparing the saved research for SNS Workbench; no providers will be called.' : 'Collecting SEO, website, and available LinkedIn evidence.', stageUpdatedAt: new Date(), errorMessage: null } }).exec();
    let providerResearch: ProviderResearch;
    if (analysis.providerResearch) {
      providerResearch = analysis.providerResearch;
      if (!analysis.domain) {
        if (!providerResearch.target?.domain) throw new Error('Saved SCI research has no target domain; local analysis cannot safely continue.');
        analysis.domain = providerResearch.target.domain;
      }
      if (!analysis.selectedCompetitors?.length && providerResearch.competitors.length) {
        analysis.selectedCompetitors = providerResearch.competitors.map((company) => ({ companyName: company.domain, domain: company.domain }));
      }
    } else {
      let targetDomainResolution: Awaited<ReturnType<typeof resolveCompanyDomain>> | null = null;
      if (!analysis.domain) {
        if (!analysis.companyName) throw new Error('Enter a target company name or domain before starting an analysis.');
        targetDomainResolution = await resolveCompanyDomain({
          companyName: analysis.companyName,
          industry: analysis.industry,
          locationCode: analysis.locationCode ?? 2840,
          languageCode: analysis.languageCode,
        });
        await analysisService.saveResolvedDomain(analysis.analysisId, targetDomainResolution.domain, targetDomainResolution.result);
        if (!targetDomainResolution.domain) throw new Error(`Could not resolve a target website for “${analysis.companyName}”: ${targetDomainResolution.result.error || targetDomainResolution.result.status}.`);
        analysis.domain = targetDomainResolution.domain;
      }
      providerResearch = await collectProviderResearch({
        domain: analysis.domain,
        linkedinCompanyUrl: analysis.linkedinCompanyUrl,
        selectedCompetitors: analysis.selectedCompetitors,
        locationCode: analysis.locationCode ?? 2840,
        languageCode: analysis.languageCode,
        keywordLimit: analysis.keywordLimit,
        competitorLimit: analysis.competitorLimit,
      });
      if (targetDomainResolution) providerResearch.targetDomainResolution = targetDomainResolution.result;
      await analysisService.saveProviderResearch(analysis.analysisId, providerResearch);
      if (!analysis.selectedCompetitors?.length && providerResearch.discoveredCompetitors?.length) {
        await analysisService.saveDiscoveredCompetitors(analysis.analysisId, providerResearch.discoveredCompetitors);
        analysis.selectedCompetitors = providerResearch.discoveredCompetitors;
      }
    }
    const fullPayload = toWorkbenchRequestPayload(analysis, providerResearch);
    const { payload: compressedPayload, estimatedTokens } = compressResearchPayloadForWorkbench(fullPayload);
    const payload = { ...compressedPayload, idempotency_key: fullPayload.idempotency_key };
    console.info(`[SCI] Dispatching ${analysis.analysisId} to SNS Workbench with ~${estimatedTokens} estimated input tokens.`);
    await AnalysisModel.updateOne({ analysisId: analysis.analysisId, status: { $ne: 'completed' } }, { $set: {
      processingStage: 'workbench_processing',
      processingMessage: usingSavedResearch ? 'Sending saved research to SNS Workbench; no providers will be called.' : 'Sending collected research to SNS Workbench for analysis and report generation.',
      stageUpdatedAt: new Date(),
    } }).exec();
    const response = await snsWorkbenchService.executeWorkflow(payload);
    if (response.status === 'failed') {
      await AnalysisModel.updateOne({ analysisId: analysis.analysisId, status: { $ne: 'completed' } }, { $set: {
        status: 'failed', processingStage: 'failed', processingMessage: response.errorMessage || 'SNS Workbench failed the analysis.',
        errorMessage: response.errorMessage || 'SNS Workbench failed the analysis.', stageUpdatedAt: new Date(),
      } }).exec();
      await analysisJobRepository.complete(job, 'failed', response.errorMessage || 'SNS Workbench failed the analysis.');
      return;
    }
    if (response.status === 'completed') {
      if (!snsWorkbenchService.hasRequiredReports(response)) {
        throw new Error('SNS Workbench reported completion without verified PDF and Excel artifacts.');
      }
      const digest = createHash('sha256').update(JSON.stringify({ analysisId: analysis.analysisId, response })).digest('hex');
      await analysisService.applyWorkbenchCallback(analysis.analysisId, response, digest);
      return;
    }
    await AnalysisModel.updateOne({ analysisId: analysis.analysisId, status: { $ne: 'completed' } }, { $set: {
      status: 'running', workflowExecutionId: response.workflowExecutionId ?? undefined,
      processingStage: 'workbench_processing',
      processingMessage: 'SNS Workbench accepted the research and is generating the analysis and reports.',
      stageUpdatedAt: new Date(), errorMessage: null,
    } }).exec();
    await analysisJobRepository.awaitCallback(analysis.analysisId);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to dispatch analysis to SNS Agent Workbench.';
    const retrySafe = error instanceof WorkbenchRequestError
      ? error.retryable
      : error instanceof Error && /temporarily unavailable|rate limit|network/i.test(error.message);
    const canRetry = retrySafe && job.attempts < MAX_ATTEMPTS;
    if (canRetry) {
      const delay = retryDelayForAttempt(job.attempts);
      await AnalysisModel.updateOne({ analysisId: analysis.analysisId }, { $set: { status: 'pending', processingStage: 'queued', processingMessage: `A temporary service issue occurred. Retry ${job.attempts} of ${MAX_ATTEMPTS} is scheduled.`, stageUpdatedAt: new Date(), errorMessage: `SCI provider or analysis service is temporarily unavailable. Retry ${job.attempts} of ${MAX_ATTEMPTS} is scheduled.` } }).exec();
      await analysisJobRepository.retry(job, new Date(Date.now() + delay), message);
      return;
    }
    await AnalysisModel.updateOne({ analysisId: analysis.analysisId }, { $set: { status: 'failed', processingStage: 'failed', processingMessage: message, stageUpdatedAt: new Date(), errorMessage: message } }).exec();
    await analysisJobRepository.complete(job, 'failed', message, retrySafe);
  }
}

async function tick(): Promise<void> {
  if (busy || !isDatabaseReady()) return;
  busy = true;
  try { await processOne(); }
  catch (error) { console.error('[Analysis Worker] Job processing failed:', error instanceof Error ? error.name : 'UnknownError'); }
  finally { busy = false; }
}

export function startAnalysisWorker(): void {
  if (started || !isDatabaseReady()) return;
  started = true;
  const schedule = () => {
    void tick().finally(() => {
      const timer = setTimeout(schedule, POLL_INTERVAL_MS);
      timer.unref();
    });
  };
  schedule();
  console.log('[Analysis Worker] MongoDB-backed analysis queue started.');
}
