import { NextFunction, Request, Response } from 'express';
import { analysisJobRepository } from '../../competitor-intelligence/repositories/analysisJobRepository';
import { success } from '../../../shared/utils/apiResponse';
import { HttpError } from '../../../shared/middleware/errorHandler';
import { analysisRepository } from '../../competitor-intelligence/repositories/analysisRepository';

export const queueController = {
  async getMetrics(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      success(res, await analysisJobRepository.getMetrics(), 'Analysis queue metrics loaded.');
    } catch (error) {
      next(error);
    }
  },
  async retryKnownSafeFailure(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const analysisId = String(req.params.id);
      const existingAnalysis = await analysisRepository.findByAnalysisId(analysisId);
      if (!existingAnalysis) { next(new HttpError(404, 'Analysis not found for this queue job.')); return; }
      const updatedJob = await analysisJobRepository.retryKnownSafeFailure(analysisId);
      if (!updatedJob) { next(new HttpError(409, 'This failed job cannot be replayed safely. It may already have reached SNS Workbench.')); return; }
      const analysis = await analysisRepository.updateByAnalysisId(updatedJob.analysisId, { status: 'pending', errorMessage: null });
      if (!analysis) { next(new HttpError(404, 'Analysis not found for this queue job.')); return; }
      success(res, { analysisId: analysis.analysisId, status: analysis.status, jobStatus: updatedJob.status }, 'Safe retry queued.', 202);
    } catch (error) { next(error); }
  },
};
