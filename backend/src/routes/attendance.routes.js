import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  getActiveMessQrSession,
  scanMessQrByCustomer,
  scanCustomerQrByStaff,
  recordManualAttendance,
  deleteAttendance,
  getAttendanceList,
  exportAttendanceExcel,
  bulkSyncAttendance,
  streamAttendanceEvents,
} from '../controllers/attendance.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

// Protect QR scan endpoints from rapid brute-force / token guessing while permitting busy counter traffic
const qrScanLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  validate: false,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'RATE_LIMITED',
    message: 'खूप जास्त QR स्कॅन विनंत्या केल्या आहेत. कृपया थोड्या सेकंदांनंतर पुन्हा प्रयत्न करा.',
  },
});

// Unified Server-Sent Events stream for real-time attendance updates
router.get(
  '/stream',
  authenticate,
  authorize(['SUPER_ADMIN', 'ADMIN', 'STAFF', 'CUSTOMER']),
  streamAttendanceEvents
);

// Mess QR Dynamic Session (Method A)
router.get('/mess-qr-session', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'STAFF', 'CUSTOMER']), getActiveMessQrSession);
router.post('/scan-mess-qr', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), qrScanLimiter, scanMessQrByCustomer);
router.post('/scan/mess-qr', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), qrScanLimiter, scanMessQrByCustomer);

// Staff Scans Customer QR (Method B) & Authenticated Offline Queue Sync (role-scoped per item)
router.post('/scan-customer-qr', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'STAFF']), qrScanLimiter, scanCustomerQrByStaff);
router.post('/bulk-sync', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'STAFF', 'CUSTOMER']), qrScanLimiter, bulkSyncAttendance);
router.post('/offline-sync', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'STAFF', 'CUSTOMER']), qrScanLimiter, bulkSyncAttendance);

// List & Manual operations (Customers strictly scoped to own customerId inside controller)
router.get('/', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'STAFF', 'CUSTOMER']), getAttendanceList);
router.post('/manual', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), recordManualAttendance);
router.delete('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), deleteAttendance);
router.get('/export/excel', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), exportAttendanceExcel);

export default router;
