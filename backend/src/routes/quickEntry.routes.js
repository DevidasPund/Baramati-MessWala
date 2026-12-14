import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  quickSearchCustomers,
  getQuickCustomerSummary,
  quickAddAttendance,
  quickRecordPayment,
} from '../controllers/quickEntry.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

const quickWriteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  validate: false,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'RATE_LIMITED',
    message: 'Too many Quick Entry requests. Please slow down briefly.',
  },
});

router.use(authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'STAFF']));

router.get('/search', quickSearchCustomers);
router.get('/customers/:customerId', getQuickCustomerSummary);
router.post('/attendance', quickWriteLimiter, quickAddAttendance);
router.post('/payments', quickWriteLimiter, quickRecordPayment);

export default router;
