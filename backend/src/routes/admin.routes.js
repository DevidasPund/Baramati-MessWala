import { Router } from 'express';
import {
  getDashboardStats,
  triggerManualBackup,
  getDailyRationPlanner,
  adminResetCustomerPin,
  getDailySummary,
  getBackupStatus,
  getOverdueReminders,
  sendOverdueReminders,
} from '../controllers/admin.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

router.get('/dashboard-stats', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getDashboardStats);
router.get('/daily-summary', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getDailySummary);
router.get('/backup-status', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getBackupStatus);
router.get('/reminders/overdue', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getOverdueReminders);
router.post('/reminders/overdue/send', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), sendOverdueReminders);
router.post('/backup/now', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), triggerManualBackup);
router.get('/ration-planner', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getDailyRationPlanner);
router.post('/customers/:id/reset-pin', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), adminResetCustomerPin);

export default router;
