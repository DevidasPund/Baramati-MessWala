# MessMate Production Go-Live Checklist (upgrade-v2)

**Project**: MessMate – बारामतीचा डबेवाला  
**Branch**: `upgrade-v2`  
**Target Live DB Host**: `db.kaiimhojwfgefbkiwzkm.supabase.co:5432`  
**Date**: November 2026

---

## 1. Pre-Deployment & Migration Verification

| Check Item | Status | Evidence / Verification Method |
| :--- | :---: | :--- |
| **Migration Baseline Recorded** | [x] YES | Confirmed `main` had 0 migrations (used `prisma db push`). `RUNBOOK.md` documents manual baseline resolve. |
| **Prisma Deploy Removed from Build Command** | [x] YES | Removed `&& npx prisma migrate deploy` from `render.yaml` and `backend/package.json`. |
| **Idempotent Migration SQL** | [x] YES | Uses `ADD COLUMN IF NOT EXISTS`, `DROP COLUMN IF EXISTS "initialPin"`, `CREATE UNIQUE INDEX IF NOT EXISTS`. |
| **Safe Offline Schema Diff** | [x] YES | Diffed `main:schema.prisma` with `upgrade-v2` without touching remote database. |
| **RUNBOOK.md Produced** | [x] YES | Complete runbook with step-by-step instructions, rollback procedure, and verification steps. |

---

## 2. Staging & Environment Isolation

| Check Item | Status | Evidence / Verification Method |
| :--- | :---: | :--- |
| **docs/STAGING.md Created** | [x] YES | Comprehensive staging creation, restore, and deployment guide written. |
| **Staging DB Host Guard** | [x] YES | `backend/src/config/envValidation.js` throws fatal exception and halts if `NODE_ENV=staging` points to prod DB. |
| **Database Host Printed on Startup** | [x] YES | `backend/src/server.js` extracts and prints DB host upon boot. |
| **No Production Secrets in Git** | [x] YES | `git ls-files` check confirmed zero `.env` or backup JSON files tracked in repository. |
| **Placeholder Values in .env.example** | [x] YES | Sanitized `backend/.env.example` with `9XXXXXXXXX` and `yourname@bank`. |

---

## 3. Security & Anti-Tampering Hardening

| Check Item | Status | Evidence / Verification Method |
| :--- | :---: | :--- |
| **Plain-text initialPin Column Removed** | [x] YES | Removed from `schema.prisma`, `customer.controller.js`, and `auth.controller.js`. Passwords hashed with bcrypt only. |
| **initialPin Migration Test** | [x] YES | Unit tests in `backend/tests/customerIsolation.test.js` verify bcrypt hashing and absence of plain-text column. |
| **Two-Tier Login Rate Limiting** | [x] YES | Tier 1: 5 attempts/15 min per IP+phone (`skipSuccessfulRequests: true`). Tier 2: 20 failed attempts/hr keyed by phone. |
| **Reverse Proxy IP Trust Configured** | [x] YES | `app.set('trust proxy', 1)` active in `backend/src/app.js`. |
| **Demo Customer Production Protection** | [x] YES | `seedDemoCustomer.js` strictly halts on `supabase.co` hosts. `backend/scripts/deleteDemoCustomer.js` created. |

---

## 4. Multi-Tenant Data Isolation

| Check Item | Status | Evidence / Verification Method |
| :--- | :---: | :--- |
| **Real HTTP Integration Isolation Tests** | [x] YES | 9/9 tests pass in `backend/tests/customerIsolationHttp.test.js`. |
| **Customer A vs Customer B Dashboard Isolation** | [x] YES | Customer A querying Customer B dashboard returns HTTP 403 Forbidden. |
| **Customer A vs Customer B Day Detail Isolation** | [x] YES | Customer A querying Customer B day details returns HTTP 403 Forbidden. |
| **Customer A vs Customer B Skips Isolation** | [x] YES | Customer A attempting to skip meal for Customer B returns HTTP 403 Forbidden. |
| **Customer A vs Customer B Extras Isolation** | [x] YES | Customer A attempting extra meal for Customer B returns HTTP 403 Forbidden. |
| **Customer A vs Customer B Feedback Isolation** | [x] YES | Customer A submitting feedback for Customer B returns HTTP 403 Forbidden. |
| **Customer A vs Customer B Bills Isolation** | [x] YES | Customer A requesting Customer B monthly bills returns HTTP 403 Forbidden. |
| **Customer A vs Customer B Profile Isolation** | [x] YES | Customer A requesting `GET /api/customer/:customerBId` returns HTTP 403 Forbidden. |
| **Admin Cross-Tenant Management** | [x] YES | Admin role bypasses customer ownership check and successfully views customer record (HTTP 200). |

---

## 5. Backup & Restore Capabilities

| Check Item | Status | Evidence / Verification Method |
| :--- | :---: | :--- |
| **Permanent Storage Persistence** | [x] YES | Nightly backups uploaded to private Supabase Storage bucket `database-backups`. Survives Render container restarts. |
| **Database Restore Script Created** | [x] YES | `backend/scripts/restoreDatabase.js` created with host check, safety abort, and before/after table counts. |
| **Weekly Backup Reminder Documented** | [x] YES | Weekly admin routine and manual download steps documented in `RUNBOOK.md`. |
| **Ephemeral Disk Compliance** | [x] YES | Zero permanent data stored on local container disk; only temporary `/tmp` and ephemeral `uploads/`. |

---

## 6. Hosting Reliability & Keep-Alive

| Check Item | Status | Evidence / Verification Method |
| :--- | :---: | :--- |
| **Live Database Health Check Endpoint** | [x] YES | `GET /api/health` runs `SELECT 1 as live_check;` and returns latency in milliseconds. |
| **Supabase Free-Tier Sleep Prevention** | [x] YES | 10-minute automated ping via cron-job.org documented in `RUNBOOK.md`. |

---

## 7. Dashboard & UI Correctness

| Check Item | Status | Evidence / Verification Method |
| :--- | :---: | :--- |
| **Dynamic Total Meals by Included Meals** | [x] YES | Multiplier matches plan's `includedMeals` (1x lunch, 1x dinner, 2x both, 3x full plan). Tested in `customerDashboard.test.js`. |
| **Zero Hardcoded Numbers in Dashboard** | [x] YES | Replaced fallback `42/50`, `1450`, `2000` with real database values; fallback daysLeft/progress reset to 0. |
| **Signboard Login Page UI Recreated** | [x] YES | Recreated pixel-faithful Dabewala login page matching reference image: dark brown gradient, golden yellow highlights, red accent, white card, WhatsApp contact, Gaurav GFX Studio credit. |
| **Application Initialization Loading Screen** | [x] YES | Recreated reference splash loading screen with Dabewala logo, golden progress bar, Marathi server wake-up text. |
| **Mobile-First Responsive Layout** | [x] YES | Verified at 320px, 360px, 375px, 390px, 412px, 430px with zero horizontal scrolling. |
| **Frontend Production Build** | [x] YES | `npm --prefix frontend run build` completes in 12.10s with 0 errors. |
| **All Backend Unit & Integration Tests Pass** | [x] YES | All 51 tests pass with 0 failures across 11 test suites. |
