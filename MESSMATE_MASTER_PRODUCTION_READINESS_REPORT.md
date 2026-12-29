# MessMate (Baramati MessWala) — Master Production Readiness Report

**Repository:** `DevidasPund/Baramati-MessWala`  
**Branch:** `upgrade-v2` (HEAD `a252403`)  
**Production Frontend:** `https://baramati-messwala-1.onrender.com`  
**Production Backend:** `https://baramati-messwala.onrender.com`  
**Database:** Supabase PostgreSQL (`prisma/schema.prisma`)  

---

## Executive Summary

Local code quality, unit/integration suites (`63/63` frontend, `339/339` backend on isolated staging), and the Vite production bundle (`0` localhost/staging/`//` matches in `frontend/dist/assets/*.js`) are verified and ready.

Production release remains **BLOCKED** until four explicit owner-approved actions are completed:
1. Upgrading the Render backend from Free Tier to always-on Starter (`0.5c-512mb`, `$7/month`) so hibernation (`hibernate-rate-limited` 429) stops.
2. Setting `VITE_API_URL=https://baramati-messwala.onrender.com` on Render frontend and redeploying both services from the pushed `upgrade-v2` commit.
3. Running the additive UTR partial unique index migration (`20261229_unique_active_utr_partial_index/migration.sql`) on production Supabase after a fresh backup.
4. Providing authorized production test credentials to verify live Customer, Admin, and Staff flows after deployment.

---

## 1. Render Backend Stability — `BLOCKED` (Live Plan) / `PASS` (Warm Endpoint & CORS)

- **Warm Health Probe:** `GET https://baramati-messwala.onrender.com/api/health` returned `HTTP/1.1 200 OK`, `database.status: "connected"`, `latencyMs: "149ms"`, `ratelimit-remaining: 991`, and `access-control-allow-origin: https://baramati-messwala-1.onrender.com`.
- **CORS Preflight Probe:** `OPTIONS https://baramati-messwala.onrender.com/api/auth/login` with `Origin: https://baramati-messwala-1.onrender.com` returned `HTTP/1.1 204 No Content`, `access-control-allow-origin: https://baramati-messwala-1.onrender.com`, `access-control-allow-methods: GET,POST,PUT,DELETE,PATCH,OPTIONS`.
- **Cold-Start / Hibernation Issue:** Under Render's Free Tier, sleeping instances return `HTTP 429 Too Many Requests` with `x-render-routing: hibernate-rate-limited`, `Server: cloudflare`, and **no `Access-Control-Allow-Origin` header**. Browsers interpret this missing CORS header as a network/connection failure rather than a 429, causing the Marathi/English connection error on login.

## 2. Render Plan Requirement — `BLOCKED` (Owner Billing Approval Required)

- `render.yaml` declares `name: messmate-backend`, `plan: starter`, `rootDir: backend`, `startCommand: node src/server.js`, `healthCheckPath: /api/health`, and `FRONTEND_URL`/`CORS_ALLOWED_ORIGINS: https://baramati-messwala-1.onrender.com`.
- However, the live `messmate-backend` service is still running on Render's Free Tier (`hibernate-rate-limited` observed).
- **Verified Render Pricing:** Entry-level always-on compute tier (`0.5c-512mb`, formerly Starter: `0.5` CPU, `512 MB` RAM, billed by the second) is **$7/month** (`$0/mo` Hobby workspace; `$25/mo` Pro workspace if applicable).

## 3. Frontend Environment Configuration — `FIXED` (Local Build) / `BLOCKED` (Live Redeploy)

- **Local `frontend/dist/` Scan:** `Select-String` across `frontend/dist/assets/*.js` for `localhost:|127\.0\.0\.1|messmate_staging|//baramati-messwala\.onrender\.com` returned **0 matches**.
- **Live Frontend:** `https://baramati-messwala-1.onrender.com` still serves an older bundle (`Es="//baramati-messwala.onrender.com/api"`).
- **Required Render Frontend Env Var:** Set `VITE_API_URL=https://baramati-messwala.onrender.com` (no trailing `/api` or protocol-relative `//`) and trigger a fresh static site build/deploy after pushing `upgrade-v2`.

## 4. Supabase Migration & Backup Review — `PASS` (Preflight & SQL) / `BLOCKED` (Production Apply)

- **Migration File:** `backend/prisma/migrations/20261229_unique_active_utr_partial_index/migration.sql` (7 lines):
  ```sql
  -- Enforce database-level duplicate UTR protection for non-rejected payments
  -- Case-insensitive and whitespace-trimmed, allowing rejected UTRs to be resubmitted if needed.
  CREATE UNIQUE INDEX IF NOT EXISTS "unique_active_payment_transaction_ref"
  ON "Payment" (LOWER(BTRIM("transactionRef")))
  WHERE "transactionRef" IS NOT NULL
    AND BTRIM("transactionRef") <> ''
    AND "status" <> 'REJECTED';
  ```
- **Line-by-Line Safety Review:**
  - `CREATE UNIQUE INDEX IF NOT EXISTS "unique_active_payment_transaction_ref"`: Additive, idempotent index creation; does not drop, alter, or delete any table or row.
  - `ON "Payment" (LOWER(BTRIM("transactionRef")))`: Enforces case-insensitive, whitespace-trimmed uniqueness on UTR/transaction references.
  - `WHERE "transactionRef" IS NOT NULL AND BTRIM("transactionRef") <> '' AND "status" <> 'REJECTED'`: Excludes null/blank references (e.g., cash payments) and `REJECTED` payments so a customer can resubmit a corrected payment with a previously rejected UTR if needed.
- **Production Read-Only Preflight (Verified):** `SELECT 1` succeeded (`supabase_ok = 1`); **0** duplicate normalized non-rejected `transactionRef` rows exist in `"Payment"`; index `unique_active_payment_transaction_ref` does not yet exist on production.
- **Existing Backups in `backups/`:**
  - `prod_supabase_pre_baseline_20261220_092340.dump` (`494827` bytes, `20-12-2026 9:24:46 AM`)
  - `prod_supabase_pre_customer_cleanup_20261216_224944.dump` (`543028` bytes)
  - `prod_supabase_20261216_213750.dump` (`542996` bytes)
- **Rollback SQL:** `DROP INDEX IF EXISTS "unique_active_payment_transaction_ref";`

## 5. Customer Login Status — `BLOCKED` (Live Production) / `PASS` (Staging)

- Live production customer login on `https://baramati-messwala-1.onrender.com` is `BLOCKED` because authorized production customer test credentials were not provided and the live frontend/backend have not yet been redeployed with the latest `upgrade-v2` changes.
- Do not invent credentials or create fake production accounts. Verify after deployment using an authorized test customer account (normal login, tab auto-switch, balance & QR pass display, EN/MR toggle).

## 6. Admin Login Status — `BLOCKED` (Live Production) / `PASS` (Staging)

- Live production admin/staff login on `https://baramati-messwala-1.onrender.com` is `BLOCKED` awaiting authorized production admin/staff credentials and Render redeploy.
- Post-deploy live test plan: sign in as Admin (`admin@baramatimesswala.com` or authorized test admin), confirm dashboard KPIs, Customer Management, Payment Management, Attendance QR Scanner, Daily Menu, and EN/MR language toggle.

## 7. Payment Workflow Status — `PASS` (Staging) / `BLOCKED` (Live Production)

- Full UPI QR manual payment lifecycle, pending verification state, duplicate UTR rejection, rejection handling, SSE live updates, polling fallback, and balance updates passed on staging.
- Live production payment verification is `BLOCKED` to avoid creating fake financial records in production Supabase.

## 8. PWA Status — `PASS` (Local Build) / `BLOCKED` (Live Redeploy)

- PWA manifest (`Baramati Messwala` / `MessMate`, standalone mode, 192x192 & 512x512 icons), service worker registration, `AppInstallQrCard`, and single `PwaInstallBanner` passed local frontend tests and Vite production build.
- Live verification on `https://baramati-messwala-1.onrender.com` requires deploying the updated `upgrade-v2` build.

## 9. Mobile Verification Status — `NOT TESTED` (Physical Devices)

- **Physical Mobile Devices:** Android Chrome PWA install, iPhone Safari "Add to Home Screen", and hardware camera QR scanning against the live HTTPS URL are `NOT TESTED` locally.
- **PWA vs Native APK:** Capacitor project files exist under `frontend/android/`, but no signed `.apk` has been built; distribution is currently via HTTPS PWA + `AppInstallQrCard`.

## 10. Frontend Test Results — `PASS`

- Command: `node --test frontend/tests/*.test.mjs`
- Result: **63 / 63 passed** (`0` failed, `0` skipped).

## 11. Backend Test Results — `PASS`

- Target: Isolated local PostgreSQL staging (`.staging_pgdata` on `127.0.0.1:5433`, now stopped cleanly).
- Results: **329 / 329 passed** (`backend/tests/*.test.js` from `backend/`) + **10 / 10 passed** (`phase5PaymentDateBounds.test.js`, `phase6NumberingStandardization.test.js`, `phase7UpiPayNow.test.js` from repo root) = **339 / 339 passed** (`0` failed, `0` skipped).

## 12. Production Build Result — `PASS`

- Command: `npm run build` in `frontend/`
- Result: **Passed** in `13.98s`, `2404` modules transformed, `0` warnings.

## 13. Security Findings — `PASS` (Code & Bundle) / `BLOCKED` (Live Auth)

- No `.env`, secrets, tokens, passwords, or database credentials appear in tracked changes or `frontend/dist/assets/*.js`.
- Production Supabase was only queried read-only (`SELECT 1` and duplicate UTR check = `0` duplicates).
- `krikbuzz-live/` remains completely untouched and untracked.

## 14. Git Changes — `PASS` (Clean Scope, Uncommitted Awaiting Approval)

Current `git status --short` on branch `upgrade-v2`:
- ` M MESSMATE_MASTER_PRODUCTION_READINESS_REPORT.md` (this updated report)
- `?? krikbuzz-live/` (untracked external folder — **must remain untouched and excluded from all Git operations**)

## 15. Remaining Blockers

1. **Render Backend Free-Tier Hibernation (`BLOCKED`):** Upgrade `messmate-backend` to Starter (`0.5c-512mb`, `$7/month`).
2. **Git Commit/Push & Render Redeploy (`BLOCKED`):** Awaiting owner approval to commit `MESSMATE_MASTER_PRODUCTION_READINESS_REPORT.md` (excluding `krikbuzz-live/`), push `upgrade-v2`, set `VITE_API_URL=https://baramati-messwala.onrender.com`, and deploy.
3. **Production Supabase Migration (`BLOCKED`):** Take a fresh `pg_dump -Fc` backup and apply `20261229_unique_active_utr_partial_index/migration.sql` via `npx prisma migrate deploy` (or direct SQL + `prisma migrate resolve --applied 20261229_unique_active_utr_partial_index` if baselined).
4. **Live Authenticated & Physical Mobile Checks (`BLOCKED` / `NOT TESTED`):** Verify Customer/Admin/Staff logins with authorized test credentials and test PWA QR install on Android Chrome + iOS Safari after deploy.

## 16. Exact Deployment Instructions (Execute Only After Owner Approval)

1. **Stage & Commit Approved Files (never `git add .`):**
   ```powershell
   git add -- MESSMATE_MASTER_PRODUCTION_READINESS_REPORT.md
   git commit -m "Update MessMate production readiness report"
   git push origin upgrade-v2
   ```
2. **Fresh Production Backup & Migration (Supabase):**
   - Run `pg_dump -Fc` to `backups/prod_supabase_pre_utr_<timestamp>.dump` and verify with `pg_restore --list`.
   - Apply `backend/prisma/migrations/20261229_unique_active_utr_partial_index/migration.sql` (via `npx prisma migrate deploy` against production `DIRECT_URL` or `psql` + `npx prisma migrate resolve --applied 20261229_unique_active_utr_partial_index`).
3. **Render Configuration & Redeploy:**
   - Upgrade `messmate-backend` plan from Free to Starter (`0.5c-512mb`, `$7/month`).
   - Confirm `messmate-backend` env vars (`CORS_ALLOWED_ORIGINS=https://baramati-messwala-1.onrender.com`, `FRONTEND_URL=https://baramati-messwala-1.onrender.com`, `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`).
   - On Render frontend (`baramati-messwala-1`), set `VITE_API_URL=https://baramati-messwala.onrender.com` and trigger **Manual Deploy -> Clear build cache & deploy**.
4. **Post-Deploy Smoke Verification:**
   - `GET https://baramati-messwala.onrender.com/api/health` -> `200 OK`
   - Test Customer, Admin, and Staff logins in browser + Android Chrome / iOS Safari QR PWA install.

## 17. Rollback Instructions

- **Database Index Rollback (instant, non-destructive):**
  ```sql
  DROP INDEX IF EXISTS "unique_active_payment_transaction_ref";
  ```
- **Application Rollback:** Use Render's **Rollback to previous deploy** on `messmate-backend` and `baramati-messwala-1`, or revert the Git commit on `upgrade-v2` and redeploy.
- **Full Database Restore (emergency only):** Restore from the pre-migration `backups/*.dump` file using `pg_restore`.

## 18. Final Client Delivery Acceptance Status — `BLOCKED` (Ready for Approved Release Execution)

| Area | Status | Notes |
|---|---|---|
| Frontend Unit & UI Tests (`63/63`) | `PASS` | Local verified |
| Backend Staging Tests (`339/339`) | `PASS` | Local `.staging_pgdata` (`5433`) verified |
| Vite Production Build & Bundle Scan | `PASS` | `2404` modules, `0` localhost/staging/`//` leaks |
| Supabase UTR Preflight & Backups | `PASS` | `0` duplicate UTRs; backups in `backups/` |
| Render Backend Warm Health & CORS | `PASS` | `200 OK`, `149ms`, exact origin allowed |
| Render Starter Plan (`$7/mo`) | `BLOCKED` | Needs owner billing upgrade from Free Tier |
| Live Frontend `VITE_API_URL` & Deploy | `BLOCKED` | Needs commit/push + Render redeploy |
| Production UTR Index Migration | `BLOCKED` | Needs fresh backup + owner approval |
| Live Customer / Admin / Staff Login | `BLOCKED` | Needs deploy + authorized test credentials |
| Physical Android / iPhone QR PWA Test | `NOT TESTED` | Test on real phones after live deploy |
