# MessMate — Maintenance Guide

- **Health Monitoring:** Check `GET https://YOUR-BACKEND-DOMAIN/api/health` (expected `200 OK`, `database.status: "connected"`).
- **Scheduled Jobs:** `backend/src/jobs/cronJobs.js` runs expiry reminders and nightly backups; keep Render scaled to 1 instance or add distributed locking before scaling horizontally.
- **Dependencies:** Review `npm audit --omit=dev` periodically; avoid `npm audit fix --force` without regression testing.
