# MessMate — Security Findings & Prioritized Remediation (P0–P3)

---

## P0 — Critical Security or Data-Loss Risks

| ID | File & Function | Root Cause | Risk | Proposed Fix | Test Required | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **P0-1** | `backend/migrate-supabase-to-firebase.js` (`transformDocument`) & `backend/scripts/migratePostgresToFirestore.js` | `migrate-supabase-to-firebase.js` deletes `transformed.password` while Prisma stores `passwordHash`; `migratePostgresToFirestore.js` explicitly copies `passwordHash`. | Bcrypt hashes written to Firestore `users` docs; unintended execution without `--execute` safety gate. | Strip `passwordHash`, `qrToken` secrets where needed, enforce explicit `--dry-run`, `--validate`, `--emulator`, `--execute`, `--resume` modes, and move auth to Firebase Auth `BCRYPT` import. | Dry-run & emulator output check confirming zero `passwordHash` fields in Firestore `users`. | **OPEN** (on `upgrade-v2`) |
| **P0-2** | `functions/index.js` (`api`) | Uses `onRequest({ cors: true })` and imports `../backend/src/app.js` outside `functions/`. | Deployment fails to resolve `../backend/src/app.js` or bypasses Express CORS allowlist. | Bundle `backend/` inside `functions/` package, unify dependencies, set `cors: false` on `onRequest`, and move cron jobs to `onSchedule`. | Firebase Functions Emulator HTTP & CORS test. | **OPEN** |
| **P0-3** | `backend/src/controllers/customer.controller.js` (`verifyCustomerStatus` on `upgrade-v2`) | On `upgrade-v2` (`db1879f`), `verifyCustomerStatus` approves `PENDING_APPROVAL` customers without checking for an admin-verified payment; fix exists only on `hardening/production-verification`. | Admin/caller could activate customers & subscriptions without verified payment. | Merge `hardening/production-verification` payment-before-approval transaction guard into `upgrade-v2`. | `customerApprovalPayment.test.js` (10 cases). | **FIXED on `hardening/production-verification`** / **PENDING MERGE** |

---

## P1 — Production Blockers

| ID | File & Function | Root Cause | Risk | Proposed Fix | Test Required | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **P1-1** | `firestore.rules` & `storage.rules` | Hardened on disk (`db1879f`), but Emulator Suite tests could not execute offline because `cloud-firestore-emulator-v1.22.0.jar` download stalled. | Rules syntax/behavior unverified against live Emulator Suite. | Run `firebase emulators:exec --only firestore,storage` once JAR is cached. | 15 emulator security rules tests (`test_emulator_rules.mjs`). | **HARDENED ON DISK / EMULATOR TEST BLOCKED** |
| **P1-2** | `backend/.env` & `backend/firebase-service-account*.json` hygiene | Local `.env` files hold live Supabase/JWT config (correctly gitignored). | Any unverified archive or accidental `git add -f` could leak secrets. | Confirmed **0** `.env` or service-account files in `git ls-files` or `git log`; rotate keys at cutover. | `git log --all --full-history` scan. | **PASS (Rotate at Cutover)** |

---

## P2 / P3 — Reliability, Performance & UX

- **P2-1 (`backend/src/jobs/cronJobs.js`):** Port `node-cron` jobs to Cloud Functions v2 `onSchedule` (`Asia/Kolkata`) with idempotency/lock guards before multi-instance Firebase deployment (PostgreSQL advisory locks already implemented on `hardening/production-verification`).
- **P2-2 (`npm audit`):** Backend `xlsx` has a high-severity advisory (no upstream fix; mitigated because `excelExport.js` only *generates* `.xlsx` and never parses untrusted uploads). Frontend `react-router-dom`/`zod`/`firebase` advisories require breaking major upgrades.
- **P3-1 (UX / Mobile):** Live daily/weekly menu wiring, IST boundaries, and 2-plan enforcement (`₹1,800` / `₹3,500`) are implemented on `hardening/production-verification` and pending merge.
