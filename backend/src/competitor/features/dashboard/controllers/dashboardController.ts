import { NextFunction, Request, Response } from 'express';
import { analysisService } from '../../competitor-intelligence/services/analysisService';
import { success } from '../../../shared/utils/apiResponse';
import { analysisOwnerScope } from '../../authentication/services/permissionService';

export const dashboardController = {
  async getStats(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ownerScope = req.authUser
        ? analysisOwnerScope(req.authUser.role, req.authUser.id, req.authUser.authSource)
        : undefined;
      const stats = await analysisService.getDashboardStats(ownerScope);
      success(res, stats, 'Dashboard statistics loaded.');
    } catch (error) {
      next(error);
    }
  },

  async getOverview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const ownerScope = req.authUser
        ? analysisOwnerScope(req.authUser.role, req.authUser.id, req.authUser.authSource)
        : undefined;
      const overview = await analysisService.getDashboardOverview(ownerScope);
      success(res, {
        stats: overview.stats,
        recentAnalyses: overview.recentAnalyses.map((item) => ({
          analysisId: item.analysisId,
          companyName: item.companyName ?? null,
          domain: item.domain,
          status: item.status,
          createdAt: item.createdAt,
          competitorsCount: item.results?.competitorsCount ?? item.competitors?.length ?? null,
          selectedCompetitorsCount: item.selectedCompetitors?.length ?? 0,
          pdfReportUrl: item.pdfReportUrl ?? null,
          excelReportUrl: item.excelReportUrl ?? null,
          hasPdfReport: Boolean(item.pdfReportData?.length || item.pdfReportUrl),
          hasExcelReport: Boolean(item.excelReportData?.length),
        })),
        performance: overview.performance,
      }, 'Dashboard overview loaded.');
    } catch (error) { next(error); }
  },
};
