import { Router } from 'express';
import {
  generateMonthlyBills,
  getInvoices,
  getInvoiceById,
  downloadInvoicePdf,
} from '../controllers/billing.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

router.post('/generate', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), generateMonthlyBills);
router.get('/', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), getInvoices);
router.get('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), getInvoiceById);
router.get('/:id/pdf', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), downloadInvoicePdf);

export default router;
