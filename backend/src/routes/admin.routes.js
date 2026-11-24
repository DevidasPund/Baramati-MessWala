import { Router } from 'express';
import { getDashboardStats, triggerManualBackup } from '../controllers/admin.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

router.get('/dashboard-stats', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getDashboardStats);
router.post('/backup/now', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), triggerManualBackup);

export default router;
