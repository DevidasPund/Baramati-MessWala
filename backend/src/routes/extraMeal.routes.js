import { Router } from 'express';
import {
  bookExtraMeal,
  createMealRequest,
  updateExtraMealStatus,
  updateMealRequestStatus,
  getExtraMeals,
  getMealRequests,
} from '../controllers/extraMeal.controller.js';
import { authenticate, authorize } from '../middleware/auth.js';

const router = Router();

// Extra meals
router.get('/', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), getExtraMeals);
router.post('/book', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), bookExtraMeal);
router.put('/:id/status', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), updateExtraMealStatus);

// Skip / Pause Requests
router.get('/requests', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), getMealRequests);
router.post('/requests', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), createMealRequest);
router.put('/requests/:id/status', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), updateMealRequestStatus);

export default router;
