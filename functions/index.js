import { onRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';

// Disable in-process node-cron inside Cloud Functions HTTP/scheduler workers;
// scheduled jobs are handled by dedicated onSchedule triggers below.
process.env.ENABLE_CRON_JOBS = 'false';

let cachedApp = null;
async function getExpressApp() {
  if (!cachedApp) {
    const { default: app } = await import('./backend/src/app.js');
    cachedApp = app;
  }
  return cachedApp;
}

/**
 * MessMate Express API wrapped in Cloud Functions v2.
 * Note: CORS is intentionally NOT set to `cors: true` here so Express's strict
 * corsOptions allowlist governs all origins and credentials.
 */
export const api = onRequest(
  {
    region: 'asia-south1',
    maxInstances: 10,
    timeoutSeconds: 60,
    memory: '512MiB',
  },
  async (req, res) => {
    try {
      const app = await getExpressApp();
      return app(req, res);
    } catch (err) {
      console.error('[Cloud Functions API] Express mount error:', err.message);
      return res.status(500).json({
        success: false,
        message: 'MessMate Cloud Functions initialization error',
      });
    }
  }
);

/**
 * 1. Daily morning job at 08:00 AM IST: Subscription expiry reminders (idempotent + advisory locked).
 */
export const scheduledExpiryReminders = onSchedule(
  {
    schedule: '0 8 * * *',
    timeZone: 'Asia/Kolkata',
    region: 'asia-south1',
    maxInstances: 1,
  },
  async () => {
    const { runExpiryRemindersJob } = await import('./backend/src/jobs/cronJobs.js');
    await runExpiryRemindersJob();
  }
);

/**
 * 2. Midnight job at 00:05 AM IST: Auto-expire past subscriptions (idempotent + advisory locked).
 */
export const scheduledAutoExpire = onSchedule(
  {
    schedule: '5 0 * * *',
    timeZone: 'Asia/Kolkata',
    region: 'asia-south1',
    maxInstances: 1,
  },
  async () => {
    const { runAutoExpireJob } = await import('./backend/src/jobs/cronJobs.js');
    await runAutoExpireJob();
  }
);

/**
 * 3. Nightly job at 02:00 AM IST: Automated database backup (idempotent + advisory locked).
 */
export const scheduledNightlyBackup = onSchedule(
  {
    schedule: '0 2 * * *',
    timeZone: 'Asia/Kolkata',
    region: 'asia-south1',
    maxInstances: 1,
  },
  async () => {
    const { runNightlyBackupJob } = await import('./backend/src/jobs/cronJobs.js');
    await runNightlyBackupJob();
  }
);
