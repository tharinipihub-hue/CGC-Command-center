import { Router } from 'express';
import { queueController } from '../controllers/queueController';
import { requireAuth, requirePermission } from '../../../shared/middleware/authentication';
import { requireDatabase, validateAnalysisId } from '../../../shared/middleware/validateRequest';

const router = Router();
router.get('/', requireAuth, requirePermission('queue:monitor'), requireDatabase, queueController.getMetrics);
router.post('/jobs/:id/retry', requireAuth, requirePermission('queue:retry'), validateAnalysisId, requireDatabase, queueController.retryKnownSafeFailure);
export default router;
