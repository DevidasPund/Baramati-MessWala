import { Router } from 'express';
import {
  getCustomers,
  getCustomerById,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  regenerateQrToken,
  getMyQrPass,
  getMyDashboardStats,
  getCustomerDashboard,
  getDayDetails,
  getCustomerSkipOverview,
  skipMealCustomer,
  requestExtraCustomer,
  submitFeedbackCustomer,
  getCustomerBillByMonth,
  verifyCustomerStatus,
  manualVerifyPhone,
  ownerResetCustomerPassword,
} from '../controllers/customer.controller.js';
import { adminResetCustomerPin } from '../controllers/admin.controller.js';
import { authenticate, authorize, verifyCustomerOwnership } from '../middleware/auth.js';

const router = Router();

// Canonical Pixel-Faithful Customer Dashboard routes
router.get('/dashboard', authenticate, verifyCustomerOwnership, getCustomerDashboard);
router.get('/me/dashboard', authenticate, verifyCustomerOwnership, getCustomerDashboard); // Aliased canonical handler
router.get('/my/dashboard', authenticate, verifyCustomerOwnership, getCustomerDashboard); // Aliased canonical handler
router.get('/day/:date', authenticate, verifyCustomerOwnership, getDayDetails);
router.get('/skip-status', authenticate, verifyCustomerOwnership, getCustomerSkipOverview);
router.post('/skip', authenticate, verifyCustomerOwnership, skipMealCustomer);
router.post('/extra', authenticate, verifyCustomerOwnership, requestExtraCustomer);
router.post('/feedback', authenticate, verifyCustomerOwnership, submitFeedbackCustomer);
router.get('/bills/:month', authenticate, verifyCustomerOwnership, getCustomerBillByMonth);
router.get('/qr-pass', authenticate, verifyCustomerOwnership, getMyQrPass);
router.get('/', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getCustomers);
router.post('/', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), createCustomer);
router.get('/:id', authenticate, verifyCustomerOwnership, getCustomerById);
router.put('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), updateCustomer);
router.delete('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), deleteCustomer);
router.post('/:id/regenerate-qr', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), regenerateQrToken);

// Owner verification and management
router.put('/:id/verify-status', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), verifyCustomerStatus);
router.post('/:id/manual-verify-phone', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), manualVerifyPhone);
router.post('/:id/reset-password', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), ownerResetCustomerPassword);
router.post('/:id/reset-pin', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), adminResetCustomerPin);

export default router;
