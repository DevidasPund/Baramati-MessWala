import { Router } from 'express';
import {
  createPayment,
  verifyPayment,
  getPayments,
  getPaymentManagementStats,
  recordManualOwnerPayment,
  toggleInvoiceStatus,
  getCustomerPaymentHistory,
  downloadPaymentReceiptPdf,
  getPaymentScreenshot,
  getUpiPaymentIntent,
  getPaymentAuditLogs,
} from '../controllers/payment.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';
import { upload } from '../middleware/upload.js';

const router = Router();

router.get('/upi-intent', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), getUpiPaymentIntent);
router.get('/stats', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getPaymentManagementStats);
router.get('/customer/:customerId/history', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getCustomerPaymentHistory);
router.post('/manual-record', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), recordManualOwnerPayment);
router.put('/invoice/:invoiceId/status', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), toggleInvoiceStatus);

router.get('/:id/screenshot', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), getPaymentScreenshot);
router.get('/', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), getPayments);
router.post('/', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), upload.single('screenshot'), createPayment);
router.get('/:id/receipt/pdf', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), downloadPaymentReceiptPdf);
router.get('/:id/audit-logs', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getPaymentAuditLogs);
router.put('/:id/verify', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), verifyPayment);

export default router;
