# MessMate – Controlled Production Release Checklist

**Project:** MessMate – Smart Mess & Tiffin Management System  
**Business:** Baramati Messwala (बारामती मेसवाला)  
**Repository:** `DevidasPund/Baramati-MessWala`  
**Branch:** `upgrade-v2` (`0	0` vs `origin/upgrade-v2`, HEAD: `a06fd5d`)  
**Backend URL:** `https://baramati-messwala.onrender.com`  
**Current Frontend Origin:** `https://baramati-messwala-1.onrender.com`  
**Target Frontend Hosting:** Vercel (`vercel.json` configured) + Render  

---

## 1. Git Change Summary

Working tree is clean (`krikbuzz-live/` is untracked and intentionally excluded). All recent release commits are already synchronized on `upgrade-v2`:

- `a06fd5d` — `MESSMATE_PHASE_4_TO_6_VERIFICATION_REPORT.md`
- `677faaa` — `MESSMATE_FINAL_DELIVERY_READINESS_AUDIT.md`, `backend/package-lock.json`, `frontend/package-lock.json`, `frontend/src/pages/customer/CustomerDashboardPage.jsx`, `frontend/src/pages/staff/StaffAttendancePage.jsx`, `frontend/src/services/apiCache.js`, `frontend/tests/floatingScanCta.test.mjs`, `frontend/tests/mealSkipUi.test.mjs`, `frontend/tests/phase8to14Regression.test.mjs`
- `e7e5d63` — `backend/src/app.js`, `frontend/index.html`, `frontend/src/App.jsx`, `frontend/src/services/apiCache.js`, `frontend/vite.config.js`
- `f71576c` — `frontend/src/components/admin/PaymentModals.jsx`, `frontend/src/pages/admin/PaymentManagementPage.jsx`

---

## 2. Security & `.gitignore` Review

- **`.gitignore` Verification (`git check-ignore -v`):**
  - `backend/.env` → ignored (`.gitignore:13`)
  - `backend/.env.staging` → ignored (`.gitignore:14`)
  - `frontend/.env` → ignored (`.gitignore:15`)
  - `.staging_pgdata/` → ignored (`.gitignore:56`)
- **Secret Scan:** `git diff` returned **0 matches** for passwords, JWT secrets, service-role keys, or database connection strings.
- **Lockfiles & Dependency Audit:**
  - `axios` patched in both `backend/package-lock.json` and `frontend/package-lock.json` via non-breaking `npm audit fix`.
  - `react-router-dom` (`6.x`) and `zod` (`3.x`) preserved to avoid breaking changes.
  - Remaining advisories (`xlsx` in backend; `react-router-dom` 7.x / `zod` 4.x major upgrades in frontend) are documented and non-blocking for current scope.

---

## 3. Database Migration Readiness

- **Production Supabase:** Untouched; `backend/prisma/schema.prisma` and `backend/prisma/migrations/` (`0_init`, `20261125_upgrade_v2_advance_and_security`, `20261214_user_must_change_password`) had **0 uncommitted changes**.
- **Staging DB History Strategy (`.staging_pgdata` previously synced via `db push`):**
  - When resetting or baselining the **local staging** `.staging_pgdata` database to match Prisma migration history without touching production Supabase:
    1. Start `.staging_pgdata` on port `5433`.
    2. Baseline each existing migration in `_prisma_migrations` using `prisma migrate resolve --applied <migration_name>` against `.env.staging`:
       - `0_init`
       - `20261125_upgrade_v2_advance_and_security`
       - `20261214_user_must_change_password`
    3. Verify with `prisma migrate status` (must report `Database schema is up to date!`).
  - **Never** run `prisma migrate reset` or `prisma db push` against production Supabase.

---

## 4. Environment Variable Checklist

### Backend (Render — `messmate-backend`)
Verify in Render Dashboard (do **not** expose values):
- `NODE_ENV=production`
- `DATABASE_URL` & `DIRECT_URL` (Supabase PostgreSQL)
- `JWT_SECRET` & `JWT_EXPIRES_IN=7d`
- `FRONTEND_URL` & `CORS_ALLOWED_ORIGINS` (see Section 6)
- `ALLOW_VERCEL_PREVIEWS=false`
- `SUPABASE_URL` & `SUPABASE_SERVICE_ROLE_KEY` (for private screenshot storage)
- Optional/Scope-Dependent: `WHATSAPP_ENABLED`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `EMAIL_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_KEY`

### Frontend (Vercel / Render)
- `frontend/.env.production` verified: `VITE_API_URL=https://baramati-messwala.onrender.com` (zero `localhost` references).
- Set `VITE_API_URL=https://baramati-messwala.onrender.com` in Vercel Project Settings → Environment Variables (`Production`).

---

## 5. Vercel Deployment Instructions

`vercel.json` is already configured (`buildCommand: cd frontend && npm install && npm run build`, `outputDirectory: frontend/dist`, SPA rewrites to `/index.html`, immutable `/assets/` cache, and security headers).

1. Connect `DevidasPund/Baramati-MessWala` (`upgrade-v2` branch) in Vercel.
2. Confirm Root Directory is repo root (`.`) so `vercel.json` applies.
3. Add Environment Variable `VITE_API_URL=https://baramati-messwala.onrender.com`.
4. Trigger deployment and record the exact production domain (`https://<your-vercel-project>.vercel.app`).

---

## 6. Render CORS Instructions (Wait for Exact Vercel Domain)

`backend/src/app.js` enforces an explicit allowlist (`CONFIRMED_PRODUCTION_ORIGINS` + `FRONTEND_URL` + `CORS_ALLOWED_ORIGINS`, with `ALLOW_VERCEL_PREVIEWS="false"`).

Once Vercel provides the exact production URL:
1. In Render Dashboard → `messmate-backend` → **Environment**:
   - Set `CORS_ALLOWED_ORIGINS`:
     `https://baramati-messwala-1.onrender.com,https://<your-exact-vercel-domain>.vercel.app`
   - Set `FRONTEND_URL` to your primary live frontend URL (e.g., `https://<your-exact-vercel-domain>.vercel.app`).
2. Keep `ALLOW_VERCEL_PREVIEWS="false"` (never enable wildcard `*.vercel.app` in production).
3. Save and redeploy `messmate-backend` on Render.

---

## 7. Production API Verification Commands

Run after Render CORS update and Vercel deployment (PowerShell):

```powershell
# 1. Health check
Invoke-WebRequest -Uri "https://baramati-messwala.onrender.com/api/health" -Method Get -UseBasicParsing

# 2. Verify Vercel origin is allowed (replace <your-exact-vercel-domain>)
Invoke-WebRequest -Uri "https://baramati-messwala.onrender.com/api/settings/public" -Method Get -Headers @{ Origin = "https://<your-exact-vercel-domain>.vercel.app" } -UseBasicParsing

# 3. Verify unauthorized origin is still rejected (expect 403)
Invoke-WebRequest -Uri "https://baramati-messwala.onrender.com/api/health" -Method Get -Headers @{ Origin = "https://unauthorized.example.com" } -UseBasicParsing

# 4. Verify protected route requires auth (expect 401)
Invoke-WebRequest -Uri "https://baramati-messwala.onrender.com/api/admin/dashboard-stats" -Method Get -UseBasicParsing
```

---

## 8. Production Smoke-Test Checklist (Read-Only / Safe)

- [ ] Homepage (`/`) loads over HTTPS with `0` console errors and `0` CORS errors.
- [ ] English ↔ Marathi (`मराठी / EN`) toggle updates headings, menu, and navigation.
- [ ] Public Menu (`/menu`) and Plans (`/plans`) load live data from Render `/api`.
- [ ] Customer login (`/login`) works and loads Customer Dashboard + QR code.
- [ ] Staff login loads Staff Dashboard; visiting `/admin/settings` redirects/denies access.
- [ ] Admin login loads Admin Dashboard, Customers, Payment Management (`Live` pill, 4 KPI cards), and Reports.
- [ ] PWA manifest (`/manifest.webmanifest`) and service worker (`/sw.js`) register cleanly on mobile Chrome.

---

## 9. Backup & Restore Instructions

Verified documentation exists in:
- `POSTGRES_BACKUP_AND_RECOVERY_GUIDE.md`
- `DATABASE_BACKUP_AND_RECOVERY.md`
- `BACKUP_VERIFICATION.md`
- `RUNBOOK.md`

Before any future production migration or major release, take a custom-format backup (`pg_dump -Fc`) and verify with `pg_restore --list` per `POSTGRES_BACKUP_AND_RECOVERY_GUIDE.md`. Never commit `.dump` or `.sql` backups to Git.

---

## 10. Remaining Blockers & Client Scope Notes

- **Mandatory for Current Web Scope:**
  1. Deploy frontend on Vercel and record exact Vercel URL.
  2. Update `CORS_ALLOWED_ORIGINS` & `FRONTEND_URL` on Render and redeploy backend.
- **External / Optional Scope (Requires Client Credentials or Additional Build):**
  1. **WhatsApp Cloud API (`WHATSAPP_ENABLED=true`):** Currently mocked; requires Meta Business `WHATSAPP_ACCESS_TOKEN` & `WHATSAPP_PHONE_NUMBER_ID`.
  2. **Transactional Email (`EMAIL_API_KEY`):** Currently mocked; requires Resend or Brevo API key.
  3. **Android APK:** Capacitor project (`frontend/android/`) is configured, but no `.apk` has been compiled/signed yet.

---

## 11. Final Client Handover Requirements

- Handover guides present: `CLIENT_HANDOVER.md`, `RUNBOOK.md`, `ROLLBACK_PLAN.md`, `DEPLOYMENT_CHECKLIST.md`.
- Provide client with live frontend URL, Render admin/staff/customer login URLs, initial Super Admin credentials (force password change if needed), and confirmation of which optional integrations (WhatsApp/Email/APK) are active vs deferred.

---

### Next Stage Commands (STOPPED — Awaiting Your Approval)

```powershell
# Commit & push checklist (only if approved)
git add MESSMATE_PRODUCTION_RELEASE_CHECKLIST.md
git commit -m "Add final production release checklist"
git push origin upgrade-v2
```
