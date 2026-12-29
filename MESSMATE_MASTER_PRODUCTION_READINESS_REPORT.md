# MessMate (Baramati Messwala) – Master Production Readiness Report

**Project:** Baramati Messwala — MessMate  
**Branch:** `upgrade-v2`  
**Production Frontend:** `https://baramati-messwala-1.onrender.com`  
**Production Backend:** `https://baramati-messwala.onrender.com`  
**Database:** Supabase PostgreSQL + Prisma ORM  
**Audit Date:** 2026-12-29 (IST)  

---

### 1. Overall Project Status
- **Status:** **BLOCKED (Code & Staging Ready; Production Deployment & Live Login Verification Blocked by Render Infrastructure & Pending Approvals)**
- All local code, security, payment, QR/PWA, and test suites pass (`339/339` backend + `63/63` frontend + `0`-warning production build), but live production acceptance criteria cannot be marked `PASS` until Render's `hibernate-rate-limited` (`429`) backend issue, Render `VITE_API_URL` redeploy, and production UTR migration are approved and executed.

---

### 2. Features Verified
- **Customer Portal (`PASS` in staging / `BLOCKED` on live Render login):** Registration, Login, Pay-Per-Meal (`₹3,500 − ₹280 = ₹3,220`) & Monthly Subscription separation, QR pass, Attendance calendar, Bills/UPI Pay Now, Meal Skip, Extra Meals, Notifications.
- **Staff Portal (`PASS` in staging):** Counter attendance terminal, QR scanning, customer search, strict RBAC denial on admin routes.
- **Admin & SUPER_ADMIN Portal (`PASS` in staging):** Dashboard KPIs, Customer Management (Monthly Tiffins & Balance), Payment Management (4 KPI cards, Live SSE pill, Details modal, Verify/Reject), Reports & CSV/Excel/PDF exports, Food Menu, Staff Management, Settings + Admin Change Password, App Installation QR Code (`https://baramati-messwala-1.onrender.com`).

---

### 3. Bugs Found
1. **Production Login Error (`BLOCKED` — Infrastructure):** Render backend (`https://baramati-messwala.onrender.com`) returns `HTTP 429 Too Many Requests` (`x-render-routing: hibernate-rate-limited`, `Server: cloudflare`) during hibernation/wakeup bursts without `Access-Control-Allow-Origin` headers, causing browser CORS failures and `"सर्व्हरशी संपर्क होऊ शकला नाही..."` on `/login`.
2. **Live Frontend Config (`BLOCKED` — Render Env/Redeploy):** Live deployed bundle on `https://baramati-messwala-1.onrender.com` has `VITE_API_URL="//baramati-messwala.onrender.com/api"` (missing `https:`) and serves an older build with a `404` on `/images/baramati-logo.png` (already removed in local `upgrade-v2`).
3. **Production DB UTR Index (`BLOCKED` — Awaiting Approval):** `unique_active_payment_transaction_ref` is applied on staging (`.staging_pgdata`), not yet applied on production Supabase (`0` duplicate rows confirmed in preflight).

---

### 4. Bugs Fixed (Earlier & Verified in Current Tree)
- **Pay-Per-Meal vs Monthly Balance (`FIXED`):** Option 1 classification (`billingCalculator.js`, `customer.controller.js`, `customerSearchService.js`, `CustomerDashboardPage.jsx`).
- **`CustomerDashboardPage.jsx` Mount Crash (`FIXED`):** Added `const plan = data?.plan || {};` (`d971cef`).
- **Protocol-Relative `VITE_API_URL` Guard (`FIXED`):** Normalized `//...` → `https://...` in `frontend/src/services/api.js`.
- **QR App Install & PWA (`FIXED`):** Added `PwaInstallBanner.jsx`, `AppInstallQrCard.jsx`, and `getOfficialAppUrl()` (`https://baramati-messwala-1.onrender.com`, rejecting `localhost`/staging).
- **Admin Password Change UI (`FIXED`):** Added Change Admin Password form in `SettingsPage.jsx`.

---

### 5. Security Findings
- **Authentication & Passwords (`PASS`):** Bcrypt hashing, `mustChangePassword`, rate-limited login, expiring reset tokens, zero plaintext PINs.
- **RBAC & Data Isolation (`PASS`):** `authenticate`, `authorize`, `verifyCustomerOwnership`, `quickEntry` router guard, cross-customer `403` isolation, signed storage URLs, magic-byte upload checks.
- **CORS (`PASS` in code & warm Render; `BLOCKED` on Render `429` edge):** Strict origin allowlist (`https://baramati-messwala-1.onrender.com`), rejects unauthorized origins (`403`).
- **Dependencies:** `axios` patched; `react-router-dom` `6.x` & `zod` `3.x` preserved (major upgrade skipped); `xlsx` has no upstream fix.
- **Secrets:** `0` secrets exposed in Git; `.env*` & `.staging_pgdata/` gitignored.

---

### 6. Database Findings
- **Production Supabase Connectivity (`PASS`):** Read-only `SELECT 1` succeeded (`supabase_ok = 1`).
- **Production UTR Preflight (`PASS`):** `0` duplicate non-rejected `transactionRef` rows in `"Payment"`.
- **Staging DB (`PASS`):** `.staging_pgdata` (`127.0.0.1:5433/messmate_staging`) passed all DB-backed tests with `unique_active_payment_transaction_ref` applied.

---

### 7. Frontend Test Results
- **`node --test frontend/tests/*.test.mjs`:** **`PASS`** — **63 / 63 passed**, `0` failed, `0` skipped.

---

### 8. Backend Test Results
- **`backend/tests/*.test.js` (`.staging_pgdata` `127.0.0.1:5433`):** **`PASS`** — **329 / 329** (from `backend/`) + **10 / 10** (3 source-path tests from repo root) = **339 / 339 passed**, `0` failed, `0` skipped.

---

### 9. Production Build Result
- **`npm run build` (`frontend/`):** **`PASS`** — `vite build` exited `0` in `13.98s` (`2404` modules, `0` warnings).

---

### 10. Mobile and PWA Test Results
- **Manifest, SW, Icons (`192x192`, `512x512`, maskable), Offline Fallback, Desktop/Mobile Emulator (`1440×900` & `390×844`):** **`PASS`** (`0` console errors, `0` horizontal overflow on staging).
- **Physical Mobile Device Install (Android Chrome / iPhone Safari hardware camera scan):** **`NOT TESTED`** (requires live HTTPS redeploy + real phone hardware).
- **Native Android APK:** **`NOT IMPLEMENTED / BLOCKED`** (Capacitor `frontend/android/` configured, no compiled/signed `.apk` artifact).

---

### 11. Render Configuration Still Required (`BLOCKED`)
1. **Backend (`messmate-backend`):** Upgrade/switch off hibernating Free Tier to **Starter** (per `render.yaml`) or resolve `x-render-routing: hibernate-rate-limited` (`429`).
2. **Frontend (`baramati-messwala-1`):** Set `VITE_API_URL=https://baramati-messwala.onrender.com` and redeploy from `upgrade-v2`.

---

### 12. Supabase Configuration Still Required (`BLOCKED`)
- Apply `backend/prisma/migrations/20261229_unique_active_utr_partial_index/migration.sql` (`CREATE UNIQUE INDEX IF NOT EXISTS "unique_active_payment_transaction_ref" ...`) after your explicit approval.
- Provision `SUPABASE_SERVICE_ROLE_KEY` on Render for private cloud proof storage (currently falls back to local `uploads/`).

---

### 13. WhatsApp Configuration Still Required (`BLOCKED`)
- Currently `WHATSAPP_ENABLED="false"` (`MOCKED` delivery).
- To enable live messages: set `WHATSAPP_ENABLED="true"`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, and `WHATSAPP_API_VERSION="v21.0"` on Render.

---

### 14. Payment Integration Status
- **Manual UPI Intent + UTR + Screenshot + Admin Verification + PDF Receipt:** **`PASS`** (staging verified). No automated bank/gateway webhook (Razorpay/Cashfree) is integrated by design.

---

### 15. Exact Files Modified / Staged
- **Working Tree:**
  - `D  rccomponentsadminAppInstallQrCard.jsx` (staged deletion preserved)
  - `?? krikbuzz-live/` (untouched, excluded)
  - Added report: `MESSMATE_MASTER_PRODUCTION_READINESS_REPORT.md`
- **No additional code edits were needed in this phase** (all safe code fixes from earlier phases are already in `upgrade-v2` HEAD `a252403`).

---

### 16. Exact Git Status
```text
D  rccomponentsadminAppInstallQrCard.jsx
?? MESSMATE_MASTER_PRODUCTION_READINESS_REPORT.md
?? krikbuzz-live/
```

---

### 17. Remaining Risks
1. Render Free-Tier hibernation `429` (`hibernate-rate-limited`) blocking live `/login`.
2. Production `baramati-messwala-1.onrender.com` running stale build with `//` `VITE_API_URL` until redeployed.
3. Unapplied `unique_active_payment_transaction_ref` index on production Supabase.
4. Mocked WhatsApp & Email (`EMAIL_API_KEY` not set) and unbuilt Android APK.

---

### 18. Final Production Deployment Checklist
- [ ] Approve committing `D  rccomponentsadminAppInstallQrCard.jsx` + report and pushing `upgrade-v2` to `origin`.
- [ ] Approve & apply `20261229_unique_active_utr_partial_index/migration.sql` on production Supabase.
- [ ] Upgrade/restart Render `messmate-backend` (Starter plan) to eliminate `hibernate-rate-limited` (`429`).
- [ ] Set `VITE_API_URL=https://baramati-messwala.onrender.com` on Render `baramati-messwala-1` and redeploy frontend.
- [ ] Verify live production Customer + Admin login, QR scan, and PWA install on real Android & iPhone devices.
