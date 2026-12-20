import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  login,
  registerCustomer,
  getMe,
  updateProfile,
  changePassword,
  forgotPassword,
  verifyResetToken,
  resetPassword,
} from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.js';
import { upload } from '../middleware/upload.js';
import { submitPublicRegistrationPayment } from '../controllers/payment.controller.js';

const router = Router();

// Rate limiter for password reset requests to protect against brute-force or SMS spam
const passwordResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes window
  max: 10, // 10 requests per 15 min per IP
  validate: false,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'खूप जास्त पासवर्ड रीसेट विनंत्या पाठवल्या आहेत. कृपया १५ मिनिटांनंतर प्रयत्न करा. (Too many password reset requests. Please try again after 15 minutes.)',
  },
});

// Rate limiter for token verification (10 attempts per hour per IP)
const verifyResetTokenLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour window
  max: 10, // 10 attempts per hour per IP
  validate: false,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'टोकन तपासणीच्या खूप जास्त विनंत्या पाठवल्या आहेत. कृपया एका तासानंतर पुन्हा प्रयत्न करा. (Too many token verification attempts from this IP. Please try again after an hour.)',
  },
});

// Rate limiter for customer registration (8 requests per hour per IP)
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour window
  max: 8,
 skip: () =>
  process.env.QA_TEST_MODE === 'true' ||
  process.env.NODE_ENV === 'test' ||
  process.env.npm_lifecycle_event === 'test',
  validate: false,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'नोंदणीच्या खूप जास्त विनंत्या पाठवल्या आहेत. कृपया एका तासानंतर पुन्हा प्रयत्न करा. (Too many registration attempts from this IP. Please try again after an hour.)',
  },
});

router.post('/login', login);
router.post('/register', registerLimiter, registerCustomer);
router.post('/register-customer', registerLimiter, registerCustomer);
router.post('/register-payment', registerLimiter, upload.single('screenshot'), submitPublicRegistrationPayment);
router.post('/change-password', authenticate, changePassword);
router.post('/forgot-password', passwordResetLimiter, forgotPassword);
router.get('/verify-reset-token', verifyResetTokenLimiter, verifyResetToken);
router.post('/reset-password', passwordResetLimiter, resetPassword);
router.get('/me', authenticate, getMe);
router.put('/update-profile', authenticate, updateProfile);

export default router;
