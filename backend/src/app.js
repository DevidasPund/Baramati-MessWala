import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import path from 'path';
import zlib from 'zlib';
import rateLimit from 'express-rate-limit';
import prisma from './config/db.js';
import { firestoreDb, isFirebaseInitialized } from './config/firebase.js';
import { getSecureStorageUrl } from './controllers/storage.controller.js';
import { authenticate, authorize } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestTimingMiddleware, markFirstHealthRequest } from './utils/timing.js';

// Route imports
import authRoutes from './routes/auth.routes.js';
import adminRoutes from './routes/admin.routes.js';
import customerRoutes from './routes/customer.routes.js';
import subscriptionRoutes from './routes/subscription.routes.js';
import attendanceRoutes from './routes/attendance.routes.js';
import menuRoutes from './routes/menu.routes.js';
import extraMealRoutes from './routes/extraMeal.routes.js';
import billingRoutes from './routes/billing.routes.js';
import paymentRoutes from './routes/payment.routes.js';
import dabbaRoutes from './routes/dabba.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import reportRoutes from './routes/report.routes.js';
import feedbackRoutes from './routes/feedback.routes.js';
import settingsRoutes from './routes/settings.routes.js';
import staffRoutes from './routes/staff.routes.js';
import quickEntryRoutes from './routes/quickEntry.routes.js';
import internalRoutes from './routes/internal.routes.js';

const app = express();

// Safe request ID and elapsed-ms timing instrumentation (no PII logged)
app.use(requestTimingMiddleware);

// Trust reverse proxy (Render, Cloudflare, AWS ALB)
// Required for accurate client IP detection in express-rate-limit, logs, and security headers
app.set('trust proxy', 1);

// Security Headers with Helmet
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false, // Allows flexible SPA integration
}));

// CORS Configuration Allowlist (Explicit confirmed origins only; no wildcard *)
const parseOriginList = (raw = '') =>
  raw
    .split(',')
    .map((url) => url.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const CONFIRMED_PRODUCTION_ORIGINS = [
  'https://baramati-messwala.web.app',
  'https://baramati-messwala.firebaseapp.com',
  'https://baramati-messwala-1.onrender.com',
];

export const getAllowedOrigins = () => {
  const devLocalOrigins =
    process.env.NODE_ENV === 'production'
      ? []
      : [
          'http://localhost:5173',
          'http://127.0.0.1:5173',
          'http://localhost:5000',
          'http://127.0.0.1:5000',
        ];

  return Array.from(
    new Set([
      ...parseOriginList(process.env.FRONTEND_URL || ''),
      ...parseOriginList(process.env.CORS_ALLOWED_ORIGINS || ''),
      ...CONFIRMED_PRODUCTION_ORIGINS,
      ...devLocalOrigins,
    ])
  );
};

export const isOriginAllowed = (origin) => {
  if (!origin) return true; // Non-browser / server-to-server / curl requests without Origin
  const normalizedOrigin = origin.trim().replace(/\/+$/, '');
  if (!normalizedOrigin || normalizedOrigin === '*') {
    return false;
  }
  if (getAllowedOrigins().includes(normalizedOrigin)) {
    return true;
  }
  if (process.env.ALLOW_VERCEL_PREVIEWS === 'true' && normalizedOrigin.endsWith('.vercel.app')) {
    return true;
  }
  return false;
};

app.use(cors({
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      callback(null, true);
    } else {
      callback(new Error(`CORS Error: Origin ${origin} not permitted.`));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Idempotency-Key'],
}));

// Body Parsers
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Lightweight gzip compression for JSON/text responses >= 1 KB (skips SSE & binary)
app.use((req, res, next) => {
  const acceptEncoding = req.headers['accept-encoding'] || '';
  if (!acceptEncoding.includes('gzip') || req.path.includes('/events')) {
    return next();
  }
  const origJson = res.json.bind(res);
  res.json = (body) => {
    const contentType = res.getHeader('Content-Type') || '';
    if (String(contentType).includes('text/event-stream')) {
      return origJson(body);
    }
    const raw = JSON.stringify(body);
    if (!raw || raw.length < 1024) {
      return origJson(body);
    }
    const gz = zlib.gzipSync(Buffer.from(raw, 'utf8'));
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Vary', 'Accept-Encoding');
    res.removeHeader('Content-Length');
    return res.send(gz);
  };
  return next();
});

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Rate Limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 1000, // Limit each IP to 1000 requests per 15 minutes
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests from this IP address. Please try again later.',
  },
});
app.use('/api/', apiLimiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes window
  max: 5, // Strictly 5 failed attempts per window per IP+phone
  skipSuccessfulRequests: true,
  validate: false,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    // Isolate by combination of client IP and phone/identifier
    const rawIdentifier = (req.body?.emailOrPhone || req.body?.phone || req.body?.email || req.body?.mobileNumber || req.body?.identifier || req.body?.username || 'anonymous').trim().toLowerCase();
    const cleanPhone = rawIdentifier.replace(/\D/g, '');
    const idKey = cleanPhone.length >= 10 ? cleanPhone.slice(-10) : rawIdentifier;
    return `${req.ip}_${idKey}`;
  },
  handler: (req, res) => {
    return res.status(429).json({
      success: false,
      message: 'खूप जास्त अयशस्वी प्रयत्न झाले आहेत. सुरक्षेसाठी हे खाते १५ मिनिटांसाठी तात्पुरते लॉक केले आहे. कृपया १५ मिनिटांनंतर पुन्हा प्रयत्न करा. (Account locked: too many login attempts. Please try again after 15 minutes.)',
      lockoutMinutes: 15,
      retryAfterSeconds: 900,
    });
  },
});

const phoneAuthLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour window
  max: 20, // 20 failed attempts per hour keyed strictly by phone
  skipSuccessfulRequests: true,
  validate: false,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const rawIdentifier = (req.body?.emailOrPhone || req.body?.phone || req.body?.mobileNumber || req.body?.identifier || req.body?.email || req.body?.username || 'anonymous').trim().toLowerCase();
    const cleanPhone = rawIdentifier.replace(/\D/g, '');
    return cleanPhone.length >= 10 ? cleanPhone.slice(-10) : (cleanPhone || rawIdentifier);
  },
  handler: (req, res) => {
    return res.status(429).json({
      success: false,
      message: 'या मोबाईल नंबरवर खूप जास्त अयशस्वी प्रयत्न झाले आहेत. सुरक्षेसाठी १ तासासाठी लॉगिन थांबवले आहे. (Too many failed attempts for this phone number. Please try again in 1 hour.)',
      lockoutHours: 1,
      retryAfterSeconds: 3600,
    });
  },
});

app.use('/api/auth/login', authLimiter, phoneAuthLimiter);

// Local uploads static serving: blocks private filenames/buckets and configures safe static options
app.use('/uploads', (req, res, next) => {
  const reqPath = req.path.toLowerCase();
  const baseName = path.basename(req.path).toLowerCase();
  if (baseName.startsWith('screenshot') || baseName.startsWith('payment')) {
    return res.status(404).json({ success: false, message: 'File not found.' });
  }
  if (
    reqPath.startsWith('/payment-screenshots') ||
    reqPath.startsWith('/customer-profiles') ||
    reqPath.startsWith('/database-backups')
  ) {
    return res.status(403).json({ success: false, message: 'Direct access to private storage assets is forbidden.' });
  }
  return next();
});
const localUploadDir = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
app.use('/uploads', express.static(localUploadDir, { index: false, dotfiles: 'deny', maxAge: '1d' }));

// Lightweight Wake-Up Health Check (no auth, no DB/Supabase/Firebase queries)
app.get('/health', (req, res) => {
  const startHr = performance.now();
  const payload = {
    status: 'healthy',
    application: 'MessMate',
  };
  markFirstHealthRequest(req.requestId, Math.round(performance.now() - startHr));
  res.status(200).json(payload);
});

// Production Database Health Check (shared by /health/db and /api/health)
const handleDatabaseHealthCheck = async (req, res) => {
  const start = Date.now();
  let dbStatus = 'disconnected';
  let latencyMs = null;

  const dbDriver = process.env.DB_DRIVER || 'postgres';
  try {
    if (typeof app.locals.healthCheckDb === 'function') {
      await app.locals.healthCheckDb();
      dbStatus = 'connected';
    } else if (dbDriver === 'firestore' && isFirebaseInitialized && firestoreDb) {
      await firestoreDb.collection('businessSettings').limit(1).get();
      dbStatus = 'connected';
    } else {
      await prisma.$queryRaw`SELECT 1 as live_check;`;
      dbStatus = 'connected';
    }
    latencyMs = Date.now() - start;
  } catch (err) {
    dbStatus = 'error';
    console.error('Database Health Check Failed:', err.message);
  }

  const isHealthy = dbStatus === 'connected';

  return res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? 'healthy' : 'unhealthy',
    application: 'MessMate',
    database: {
      driver: dbDriver,
      status: dbStatus,
      latencyMs: latencyMs !== null ? `${latencyMs}ms` : 'N/A',
    },
    firebase: {
      configured: isFirebaseInitialized,
    },
    timestamp: new Date().toISOString(),
  });
};

app.get('/health/db', handleDatabaseHealthCheck);
app.get('/api/health', handleDatabaseHealthCheck);

// Secure signed URL generator for private Supabase Storage files
app.get('/api/storage/secure-url', authenticate, authorize(['SUPER_ADMIN', 'ADMIN', 'CUSTOMER']), getSecureStorageUrl);

// Domain Routes
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/customer', customerRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/menu', menuRoutes);
app.use('/api/extra-meals', extraMealRoutes);
app.use('/api/invoices', billingRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/dabba', dabbaRoutes);
app.use('/api/quick-entry', quickEntryRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/feedback', feedbackRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/internal', internalRoutes);

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: `API endpoint ${req.originalUrl} not found on MessMate Server.`,
  });
});

// Centralized error handler
app.use(errorHandler);

export default app;
