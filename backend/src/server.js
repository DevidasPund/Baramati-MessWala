import dotenv from 'dotenv';
dotenv.config();

import { validateEnv } from './config/envValidation.js';
validateEnv();

import app from './app.js';
import prisma from './config/db.js';
import { initCronJobs } from './jobs/cronJobs.js';
import { storageService } from './integrations/storage.js';
import { ensureCanonicalTwoPlans } from './controllers/subscription.controller.js';
import { markServerListening } from './utils/timing.js';

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, '0.0.0.0', () => {
  markServerListening();
  let dbHost = 'unknown';
  try {
    const url = new URL((process.env.DATABASE_URL || '').replace(/^postgresql:\/\//, 'http://'));
    dbHost = url.host;
  } catch {
    dbHost = 'unparseable';
  }

  console.log(`====================================================`);
  console.log(`MessMate Server – Baramati Messwala Backend Running!`);
  console.log(`Port: ${PORT} | Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`Frontend URL: ${process.env.FRONTEND_URL || 'http://localhost:5173'}`);
  console.log(`Database Host: ${dbHost}`);
  console.log(`API URL: http://localhost:${PORT}/api/health`);
  console.log(`====================================================`);

  // Initialize storage buckets safely without crashing if unconfigured
  storageService.initBuckets().catch((err) => {
    console.warn('[Storage Service] Bucket initialization warning:', err.message);
  });

  ensureCanonicalTwoPlans({ forceUpdate: true }).catch((err) => {
    console.warn('[Plans Sync] Subscription plans sync warning:', err.message);
  });

  // Initialize automated cron schedulers
  initCronJobs();
});

// Handle unhandled rejections
process.on('unhandledRejection', (err) => {
  console.error('Unhandled Promise Rejection:', err?.message || err);
});

const gracefulShutdown = (signal) => {
  console.log(`[MessMate Server] Received ${signal}. Shutting down gracefully...`);
  server.close(async () => {
    try {
      await prisma.$disconnect();
    } catch {
      // Ignore disconnect errors during shutdown
    }
    process.exit(0);
  });
  setTimeout(() => {
    process.exit(1);
  }, 10000).unref();
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
