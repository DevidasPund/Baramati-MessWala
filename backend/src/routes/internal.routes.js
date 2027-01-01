import { Router } from 'express';
import crypto from 'crypto';
import {
  runDailyRemindersJob,
  runAutoExpireJob,
  runNightlyBackupJob,
} from '../jobs/cronJobs.js';

const router = Router();

const JOB_RUNNERS = {
  'daily-reminders': runDailyRemindersJob,
  'auto-expire': runAutoExpireJob,
  'nightly-backup': runNightlyBackupJob,
};

const verifySchedulerSecret = (req, res, next) => {
  const configuredSecret = process.env.SCHEDULER_SHARED_SECRET;
  if (!configuredSecret) {
    return res.status(503).json({
      success: false,
      message: 'Scheduler endpoint is not configured.',
    });
  }

  const providedSecret = String(req.headers['x-scheduler-secret'] || '');
  const expectedBuf = Buffer.from(configuredSecret, 'utf8');
  const providedBuf = Buffer.from(providedSecret, 'utf8');

  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return res.status(401).json({
      success: false,
      message: 'Unauthorized scheduler request.',
    });
  }

  return next();
};

router.post('/jobs/:jobName', verifySchedulerSecret, async (req, res, next) => {
  try {
    const { jobName } = req.params;
    const runner = JOB_RUNNERS[jobName];

    if (!runner) {
      return res.status(400).json({
        success: false,
        message: `Unknown scheduled job: ${jobName}`,
      });
    }

    const result = await runner();
    return res.status(200).json({
      success: true,
      job: jobName,
      result: result ?? { executed: true },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
