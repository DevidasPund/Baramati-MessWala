import { Router } from 'express';
import {
  getAnalyticsReport,
  getBusinessReport,
  exportReportExcel,
  exportReportCsv,
  exportReportPdf,
} from '../controllers/report.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

router.get('/analytics', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getAnalyticsReport);
router.get('/business', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getBusinessReport);
router.get('/export/excel', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), exportReportExcel);
router.get('/export/csv', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), exportReportCsv);
router.get('/export/pdf', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), exportReportPdf);

export default router;
