# MessMate — Google Cloud Run Deployment Audit

**Project:** Baramati Messwala (MessMate)  
**Branch:** `upgrade-v2`  
**Target Architecture:** `React + Vite (Firebase Hosting)` -> `Google Cloud Run (asia-south1)` -> `Supabase PostgreSQL + Supabase Storage`  
**Existing Rollback Backend:** `https://baramati-messwala.onrender.com` (Render Free Web Service)  
**Production Frontend:** `https://baramati-messwala.web.app` (Firebase project `baramati-messwala`)

---

## 1. Runtime & Entrypoint Audit

| Component | Verified Value | Notes for Cloud Run |
|---|---|---|
| Node.js Engine | `>=20` (`backend/package.json`) | Use `node:20-slim` base image |
| Entrypoint | `backend/src/server.js` (`npm start` / `node src/server.js`) | Clean startup with `validateEnv()`, `initBuckets()`, `ensureCanonicalTwoPlans()`, `initCronJobs()` |
| Port Binding | `process.env.PORT \|\| 5000` | Cloud Run injects `PORT=8080`; bind to `0.0.0.0` |
| Framework | Express `^4.21.2` | `app.set('trust proxy', 1)` already enabled in `backend/src/app.js` |
| ORM | Prisma `^6.4.0` (`@prisma/client` in `dependencies`, `prisma` CLI in `devDependencies`) | Requires `openssl` + `ca-certificates` in `node:20-slim` and `npx prisma generate` during Docker build |

---

## 2. Database & Migration Readiness (`Supabase PostgreSQL`)

- **Datasource (`backend/prisma/schema.prisma`):**
  - `url = env("DATABASE_URL")` — Use Supabase Session/Transaction Pooler URL for Cloud Run runtime.
  - `directUrl = env("DIRECT_URL")` — Direct PostgreSQL connection used for `npx prisma migrate deploy` (never run destructive `migrate reset` or `db push` in production).
- **Connection Pooling:** Cloud Run containers scale per-request/concurrency. Using the pooled `DATABASE_URL` prevents exhausting direct PostgreSQL connection slots on Supabase.
- **Database Sleep Policy:** Supabase Free tier projects pause after 7 days of inactivity. Upgrading to Supabase Pro/paid compute is required if guaranteed zero-inactivity-pause is needed; periodic HTTP `/api/health` pings do not replace Supabase's official compute tier guarantees.

---

## 3. Storage Audit (`backend/src/integrations/storage.js`)

- **Buckets Configured:** `customer-profiles`, `food-images`, `payment-screenshots`, `business-assets`, `database-backups`.
- **Production Fail-Closed Behavior:** Already verified in `backend/src/integrations/storage.js`:
  - When `NODE_ENV === 'production'`, `uploadFile()` throws an explicit error (`Supabase Storage must be configured in production.` / `Storage upload failed in production`) instead of silently falling back to ephemeral local disk.
- **Required Production Keys:** `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`.
- **Backup Note (`backend/src/utils/backupService.js`):** Writes a JSON backup to `backend/backups/` (ephemeral on Cloud Run) and uploads the permanent copy to the `database-backups` Supabase Storage bucket.

---

## 4. Health Endpoints & Probes

- **`GET /health`:** Lightweight wake-up / Cloud Run startup & liveness probe (no auth, no DB/external calls). Updated to return HTTP `200` with `{"status":"healthy","application":"MessMate"}`.
- **`GET /api/health`:** Deep readiness check (runs `SELECT 1` via Prisma). Returns HTTP `200` with `{"status":"healthy","application":"MessMate","database":{"driver":"postgres","status":"connected","latencyMs":"..."}}` or HTTP `503` when DB is unreachable.

---

## 5. Scheduled Jobs (`backend/src/jobs/cronJobs.js`)

Three `node-cron` jobs (`Asia/Kolkata`) currently run inside the Node process using PostgreSQL advisory locks (`pg_try_advisory_lock`):
1. `0 8 * * *` (`800001`): `runDailyRemindersJob`
2. `5 0 * * *` (`800002`): `runAutoExpireJob`
3. `0 2 * * *` (`800003`): `runNightlyBackupJob`

**Cloud Run Impact:**
- With `min-instances=0` (scale-to-zero), in-process `node-cron` will **not** fire when zero containers are running.
- **Migration Path:** Set `ENABLE_CRON_JOBS=false` on Cloud Run once Cloud Scheduler is configured, and trigger `POST /api/internal/jobs/:jobName` (`daily-reminders`, `auto-expire`, `nightly-backup`) from Google Cloud Scheduler with `x-scheduler-secret` (`SCHEDULER_SHARED_SECRET`). In-process `node-cron` remains preserved for single-server/Render compatibility.

---

## 6. Real-Time SSE & Rate Limiting

- **SSE (`backend/src/utils/realtimeHub.js`):** Uses in-memory `clients` Map with `25000ms` keepalive comments (`: keepalive ...`), `X-Accel-Buffering: no`, and `req.on('close', cleanup)`.
- **Cloud Run Constraints:**
  - Cloud Run default request timeout is 300s (configurable up to 3600s for SSE, or clients reconnect cleanly via `EventSource` + polling fallback already implemented in frontend).
  - In-memory SSE hub only broadcasts within a single container instance; set `--max-instances=1` (or keep low instance count) if single-hub broadcast consistency is desired without Redis pub/sub.
- **Rate Limiting (`backend/src/app.js`):** Uses `express-rate-limit` (`authLimiter`, `phoneAuthLimiter`) with `trust proxy = 1` so `X-Forwarded-For` from Cloud Run's load balancer resolves the client IP correctly. In-memory rate-limit counters are per-instance.

---

## 7. CORS & Frontend Integration

- `backend/src/app.js` already includes `https://baramati-messwala.web.app`, `https://baramati-messwala.firebaseapp.com`, and `https://baramati-messwala-1.onrender.com` in `CONFIRMED_PRODUCTION_ORIGINS`, plus `CORS_ALLOWED_ORIGINS` and `FRONTEND_URL`.
- **Deployment Options for Frontend (`frontend/`):**
  1. Set `VITE_API_URL=https://<cloud-run-service-url>` during `npm run build` and deploy to Firebase Hosting.
  2. Or configure Firebase Hosting `/api/**` rewrite in `firebase.json` pointing to the Cloud Run service (`asia-south1`).
