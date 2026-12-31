import { Router } from 'express';
import { dashboardController } from '../controllers/dashboardController';
import { requireDatabase } from '../../../shared/middleware/validateRequest';
import { requireAuth, requirePermission } from '../../../shared/middleware/authentication';

const router = Router();

router.get('/stats', requireAuth, requirePermission('dashboard:view'), requireDatabase, dashboardController.getStats);
router.get('/overview', requireAuth, requirePermission('dashboard:view'), requireDatabase, dashboardController.getOverview);

export default router;
