# MessMate — Google Cloud Run Environment & Secret Manager Template

Never commit real secrets, connection strings, JWT keys, or service role keys.  
Store sensitive values in **Google Secret Manager** and pass non-sensitive configuration as Cloud Run environment variables.

---

## 1. Secret Manager Secrets (Sensitive)

Create each of the following secrets in Google Cloud Console (`Security -> Secret Manager`) or via `gcloud secrets create`:

| Secret Name | Purpose | Notes |
|---|---|---|
| `DATABASE_URL` | Supabase PostgreSQL pooled connection string | Use Supabase Pooler (`pgbouncer=true` / port `6543`) for Cloud Run runtime |
| `DIRECT_URL` | Supabase PostgreSQL direct connection string | Used for `npx prisma migrate deploy` (port `5432`) |
| `JWT_SECRET` | JWT signing key | Must be >= 32 random characters in production |
| `SUPABASE_URL` | Supabase project REST URL | `https://<project-ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | Supabase anon key | Public project key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase admin storage key | Required for private bucket uploads & signed URLs |
| `SCHEDULER_SHARED_SECRET` | Shared secret for Cloud Scheduler | Sent in `x-scheduler-secret` header to `POST /api/internal/jobs/:jobName` |

Optional secrets (if configured in your deployment):
- `EMAIL_API_KEY` (when `EMAIL_PROVIDER` is enabled)
- `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` (when WhatsApp Cloud API is enabled)

---

## 2. Cloud Run Environment Variables (Non-Secret)

| Variable | Recommended Value |
|---|---|
| `NODE_ENV` | `production` |
| `PORT` | `8080` (automatically injected by Cloud Run; do not override manually in `--set-env-vars`) |
| `FRONTEND_URL` | `https://baramati-messwala.web.app` |
| `CORS_ALLOWED_ORIGINS` | `https://baramati-messwala.web.app,https://baramati-messwala.firebaseapp.com` |
| `ENABLE_CRON_JOBS` | `false` (once Cloud Scheduler jobs are active; `true` only if running without Cloud Scheduler on `min-instances=1`) |
| `JWT_EXPIRES_IN` | `7d` |
