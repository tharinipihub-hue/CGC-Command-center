import { Router } from 'express';
import { authController } from '../controllers/authController';
import { requireAuth, requirePermission } from '../../../shared/middleware/authentication';

const router = Router();

router.get('/me', requireAuth, requirePermission('session:read'), authController.me);

export default router;
