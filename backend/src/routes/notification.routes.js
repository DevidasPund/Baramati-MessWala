import { Router } from 'express';
import {
  getNotifications,
  markAsRead,
  sendAnnouncement,
  getOwnerReminders,
  generateOwnerRemindersNow,
  toggleOwnerReminderHandled,
} from '../controllers/notification.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

// Owner-only Daily WhatsApp Reminder List routes
router.get('/reminders', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), getOwnerReminders);
router.post('/reminders/generate', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), generateOwnerRemindersNow);
router.put('/reminders/:id/handled', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), toggleOwnerReminderHandled);

router.get('/', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), getNotifications);
router.get('/my', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), getNotifications);
router.put('/:id/read', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), markAsRead);
router.post('/broadcast', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), sendAnnouncement);
router.post('/announcements', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), sendAnnouncement);

export default router;
