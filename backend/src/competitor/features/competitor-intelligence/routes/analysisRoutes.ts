import { Router } from 'express';
import { analysisController } from '../controllers/analysisController';
import { createAnalysisRateLimiter } from '../../../shared/middleware/rateLimiter';
import {
  requireDatabase,
  validateCreateAnalysis,
  validateIdempotencyKey,
} from '../../../shared/middleware/validateRequest';
import { requireAuth, requirePermission, requireWorkbenchCallbackSecret } from '../../../shared/middleware/authentication';
import { validateAnalysisId, validateAnalysisQuery, validateWorkbenchCallback } from '../../../shared/middleware/validateRequest';

const router = Router();

// SNS callbacks authenticate with their dedicated shared secret, not a user session.
router.post('/:id/webhook', requireWorkbenchCallbackSecret, validateAnalysisId, validateWorkbenchCallback, requireDatabase, analysisController.handleWebhookCallback);
router.use(requireAuth);

router.post(
  '/',
  createAnalysisRateLimiter,
  requireDatabase,
  requirePermission('analysis:create'),
  validateIdempotencyKey,
  validateCreateAnalysis,
  analysisController.create,
);
router.post('/:id/recover-saved-research', requirePermission('analysis:create'), validateAnalysisId, requireDatabase, analysisController.recoverFromSavedResearch);
router.delete('/bulk', requirePermission('analysis:create'), requireDatabase, analysisController.deleteAnalyses);
router.delete('/:id', requirePermission('analysis:create'), validateAnalysisId, requireDatabase, analysisController.deleteAnalysis);
router.get('/workbench/status', requirePermission('analysis:read'), analysisController.getWorkbenchStatus);
router.get('/', requirePermission('analysis:read'), validateAnalysisQuery, requireDatabase, analysisController.list);
router.get('/:id', requirePermission('analysis:read'), validateAnalysisId, requireDatabase, analysisController.getById);
router.get('/:id/status', requirePermission('analysis:read'), validateAnalysisId, requireDatabase, analysisController.getStatus);
router.get('/:id/reports/pdf', requirePermission('reports:read'), validateAnalysisId, requireDatabase, analysisController.getPdf);
router.get('/:id/reports/xlsx', requirePermission('reports:read'), validateAnalysisId, requireDatabase, analysisController.getExcel);
router.get('/:id/reports', requirePermission('reports:read'), validateAnalysisId, requireDatabase, analysisController.getReports);
export default router;
