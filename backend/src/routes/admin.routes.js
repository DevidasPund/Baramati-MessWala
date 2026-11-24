import { Router } from 'express';
import { getDashboardStats, triggerManualBackup, getDailyRationPlanner } from '../controllers/admin.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

router.get('/dashboard-stats', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getDashboardStats);
router.post('/backup/now', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), triggerManualBackup);
router.get('/ration-planner', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getDailyRationPlanner);

export default router;
