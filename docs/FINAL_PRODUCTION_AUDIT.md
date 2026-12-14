# MessMate (Baramati Messwala) — Final Production Readiness & Firebase Audit

**Branch:** `upgrade-v2`  
**Backup Branch:** `backup-upgrade-v2-pre-reconcile` (`db1879f`)  
**Protected Production Firebase Project:** `baramati-messwala` (`303461128503`)  
**Staging Firebase Alias:** `messmate-staging`  
**Audit Updated:** 2026-12-14  

---

## 1. Executive Summary & Overall Status

| Area | Status | Notes |
| :--- | :--- | :--- |
| Backend Express API & Business Logic | **COMPLETE AND VERIFIED** | `166/166` automated backend tests pass against local PostgreSQL 17 staging (`127.0.0.1:5433/messmate_staging`). |
| Canonical Two-Plan Enforcement (₹1,800 / ₹3,500) | **COMPLETE AND VERIFIED** | Verified via `subscriptionPlans.test.js` (`M-LUNCH-ONLY` ₹1,800, `M-FULL-2MEAL` ₹3,500, 30-day duration). |
| Firestore & Storage Security Rules | **COMPLETE AND VERIFIED** | `42/42` emulator tests pass (`test_emulator_rules.mjs`) including `dashboardSummaries` owner/staff isolation and client write denial. |
| Firestore Adapter & O(1) Dashboard Summaries | **COMPLETE AND VERIFIED** | `6/6` emulator transaction & drift reconciliation tests pass (`test_firestore_adapter_summaries.mjs`). |
| Staging BCRYPT Auth & Synthetic Import (Emulator) | **COMPLETE AND VERIFIED (EMULATOR)** | `testStagingBcryptAuth.js --emulator` and `importUsersToFirebaseAuth.js --emulator --synthetic` (`2/2` imported, `0` failed) passed. |
| Staging Postgres -> Firestore Migration Verification | **COMPLETE AND VERIFIED (STAGING/EMULATOR)** | `migratePostgresToFirestore.js` passed `--dry-run`, `--validate` (`0` referential errors), and `--emulator` (`29/29` staging rows migrated, `0` failed, `0` duplicates). |
| Real-Time Listener Optimization | **COMPLETE AND VERIFIED** | Bounded `limit` enforcement (`50`/`100`), safe dependency keys, unmount cleanup, and `useFirestoreDocument` O(1) hook in `frontend/src/services/useFirestoreRealtime.js`. |
| Frontend Production Build & Code Splitting | **COMPLETE AND VERIFIED** | Vite build succeeds (`2379` modules, `30.64s`), route chunks split by role/module. |
| PWA Service Worker Cache Safety | **COMPLETE AND VERIFIED** | `frontend/public/sw.js` skips cross-origin, `/api`, `/uploads`, and non-GET requests. |
| Live `messmate-staging` Firebase Auth Verification | **BLOCKED BY EXTERNAL CONFIGURATION** | No `firebase-service-account*.json` or `FIREBASE_SERVICE_ACCOUNT_KEY` / `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` configured in `backend/.env.staging`. |
| Live Supabase -> Firestore Data Migration | **BLOCKED BY EXTERNAL CONFIGURATION** | `backend/.env` has placeholder Supabase DB credentials (`Authentication failed`) and empty `SUPABASE_SERVICE_ROLE_KEY`. |
| Capacitor Android APK Build (`frontend/android/`) | **BLOCKED BY EXTERNAL CONFIGURATION** | Scaffolded (`in.baramatimesswala.messmate`); JDK `25.0.4.1` present, but Android Studio / Android SDK / `adb` / `ANDROID_HOME` are missing. |
| Production Deployment (Render / Vercel / Firebase) | **NOT EXECUTED (AWAITING APPROVAL)** | Configs (`render.yaml`, `vercel.json`, `firebase.json`, `.firebaserc`) verified; production deploy & `git push` paused per owner policy. |

---

## 2. Database Migration Path, Mapping & Verification Report

### Source of Truth & Cutover Strategy
- **Current Source of Truth:** PostgreSQL / Supabase (`kaiimhojwfgefbkiwzkm`) via Prisma ORM.
- **Target Destination:** Cloud Firestore (`users`, `customers`, `staff`, `subscriptionPlans`, `subscriptions`, `attendance`, `mealBookings`, `invoices`, `invoiceItems`, `payments`, `notifications`, `feedback`, `complaints`, `businessSettings`, `auditLogs`, `passwordResets`, `dashboardSummaries`) + Firebase Auth (separate BCRYPT import via `importUsersToFirebaseAuth.js`).
- **ID Mapping & Relationships:** Preserves PostgreSQL UUIDs as Firestore document IDs and Firebase Auth `uid`, except `attendance` which uses composite deterministic ID `${customerId}_${YYYY-MM-DD}_${mealType}` to prevent duplicate meal scans.
- **Monetary & Timestamp Handling:** `roundMoney()` rounds to 2 decimal places (`Number.EPSILON`); `toIso()` normalizes timestamps to ISO-8601 strings; `toDateYmdIST()` enforces `Asia/Kolkata` (`YYYY-MM-DD`).
- **Secret Isolation:** `migratePostgresToFirestore.js` explicitly throws if `passwordHash`, `password`, or `tokenHash` appears in any Firestore document payload, storing only `hasPasswordHash: Boolean(u.passwordHash)` in `users`.
- **Rollback Strategy:** Dual-driver `DB_DRIVER=postgres|firestore` in Express allows instant rollback to Supabase PostgreSQL; `.migration_pg_checkpoint.json` and `.auth_import_checkpoint.json` support `--resume` without re-writing completed records.

### Local Staging Migration Verification (`127.0.0.1:5433/messmate_staging` -> `messmate-local` Emulator)
- **Command Modes Executed:** `--dry-run`, `--validate`, and `--emulator --project=messmate-local`.
- **Referential Integrity (`--validate`):** `customersMissingUser: 0`, `subscriptionsMissingCustomer: 0`, `subscriptionsMissingPlan: 0`, `attendanceMissingCustomer: 0`, `invoicesMissingCustomer: 0`, `invoiceItemsMissingInvoice: 0`, `paymentsMissingCustomer: 0`, `paymentsMissingInvoice: 0`.
- **Collection Counts (`--emulator`):**
  - `users`: `1` source, `1` migrated, `0` failed, `0` duplicates
  - `subscriptionPlans`: `2` source, `2` migrated, `0` failed, `0` duplicates
  - `businessSettings`: `1` source, `1` migrated, `0` failed, `0` duplicates
  - `auditLogs`: `25` source, `25` migrated, `0` failed, `0` duplicates
  - Remaining customer/financial collections (`customers`, `staff`, `subscriptions`, `attendance`, `mealBookings`, `invoices`, `invoiceItems`, `payments`, `notifications`, `feedback`, `complaints`, `passwordResets`): `0` in cleaned staging DB (`MIGRATED`).
- **Important:** Emulator migration proves pipeline correctness against staging data only; live Supabase -> Firestore migration has **not** run and remains blocked until production Supabase credentials and Firebase Admin credentials are supplied on an authorized host.

---

## 3. Authentication & Security Status
- **Express Staging Auth (`127.0.0.1:5433/messmate_staging`):** Verified across `loginFlow.test.js`, `registrationAndAuthQA.test.js`, `customerIsolationHttp.test.js`, `studentRegistration.test.js`, and `firebaseAuthMiddleware.test.js` (`166/166` backend tests passing). Admin, Staff, and Customer logins, role gates (`403`), and missing/invalid bearer token rejections (`401`) all pass.
- **Firebase Auth BCRYPT Compatibility (Emulator):** `testStagingBcryptAuth.js --emulator` and `importUsersToFirebaseAuth.js --emulator --synthetic` (`2/2` users: synthetic `ADMIN` + `CUSTOMER`) passed with preserved UUIDs, `role`/`customerId`/`staffId` Custom Claims, and ID token verification. Live `messmate-staging` Admin SDK sign-in test remains `BLOCKED` due to missing staging Admin SDK credentials.
- **Firestore & Storage Rules (`42/42` Emulator Tests Passed):**
  - `firestore.rules` updated to allow read-only O(1) access to `dashboardSummaries/admin` (`isStaff()`) and `dashboardSummaries/customer_{customerId}` (`isStaff()` or matching `request.auth.token.customerId`), with `allow write: if false;`.
  - Verified customer isolation, privilege-escalation blocks (`status`, `advanceBalance`, `payments`, `dashboardSummaries`), staff restrictions, unauthenticated denials, and private Storage paths (`payments/`, `customer-profiles/`, `invoices/`, `database-backups/`).

---

## 4. Real-Time Listeners, Dashboard Summaries & Performance
- **Real-Time Listeners (`frontend/src/services/useFirestoreRealtime.js`):**
  - Enforces bounded queries (`DEFAULT_REALTIME_LIMIT = 50`, max `100`) so unbounded collection listeners never occur.
  - Uses `buildSafeConstraintKey()` / explicit `key` to prevent circular JSON errors and duplicate re-subscriptions.
  - Cleans up `onSnapshot` listeners via `active` flag and `unsubscribeRef.current()` on unmount/dependency change; supports `enabled` flag and `useFirestoreDocument` O(1) listener.
- **Dashboard Summary Reconciliation (`backend/src/repositories/firestoreAdapter.js`):**
  - `test_firestore_adapter_summaries.mjs` passed `6/6`: transactional increments (`recordAttendanceAtomic`, `verifyPaymentAtomic`, `activateSubscriptionAtomic`), duplicate attendance block (`DUPLICATE_ATTENDANCE`), payment verification idempotency, and `reconcileAdminDashboardSummary()` / `reconcileCustomerDashboardSummary()` matching underlying collections.
- **Frontend Production Build (`vite v5.4.21`):** `2379` modules, built in `30.64s`. (`vendor-*.js` is `852.67 kB`, gzip `239.79 kB` — functional, optional `manualChunks` split recommended later).
- **Local API Latency Benchmarks (5 warmed requests each):**
  - `GET /api/health`: `200`, avg `8.47ms`
  - `GET /api/subscriptions/plans`: `200`, avg `7.22ms`
  - `POST /api/auth/login` (invalid creds + rate limiter): avg `3.77ms`, HTTP `429` enforced on 6th attempt.

---

## 5. Deployment & Android APK Readiness

### Deployment Configurations (Prepared — Not Deployed)
- **Render (`render.yaml`):** `messmate-backend` (`rootDir: backend`, `buildCommand: npm install && npx prisma generate`, `startCommand: node src/server.js`, `healthCheckPath: /api/health`, `autoDeploy: false`, `region: singapore`).
- **Vercel (`vercel.json`):** `buildCommand: cd frontend && npm install && npm run build`, `outputDirectory: frontend/dist`, SPA fallback rewrite to `/index.html`, security headers (`nosniff`, `DENY`, `Referrer-Policy`), long-term cache on `/assets/*`.
- **Firebase (`firebase.json`, `.firebaserc`):** Rules (`firestore.rules`, `storage.rules`), `firestore.indexes.json`, Hosting (`frontend/dist`, APK `Content-Type: application/vnd.android.package-archive`), Cloud Functions v2 (`functions/`), aliases (`default: demo-messmate-local`, `staging: messmate-staging`).

### Required Credentials / Environment Variables (Names Only — Never Expose Values)
- **Backend Staging (`backend/.env.staging`) — Missing for Firebase Admin:** `FIREBASE_SERVICE_ACCOUNT_KEY` (or `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`) for `messmate-staging`.
- **Backend Production / Migration (`backend/.env` / Render):** `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `FRONTEND_URL`, `FIREBASE_SERVICE_ACCOUNT_KEY` (or `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`), `OWNER_PHONE`, `SECONDARY_OWNER_PHONE`, `WHATSAPP_*` (if enabled).
- **Frontend Production (Vercel / `.env.production`):** `VITE_API_URL`, `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`.

### Android APK Readiness (`frontend/android/`, `in.baramatimesswala.messmate`)
- **Installed:** Java JDK (`Temurin OpenJDK 25.0.4.1 LTS`), Gradle wrapper (`9.8.2`), Capacitor `@capacitor/android@9.1.1`.
- **Missing (`BLOCKED`):** Android Studio, Android SDK (API 35 / Build-Tools / Platform-Tools), `adb`, `ANDROID_HOME` environment variable.
- **APK Build Checklist:**
  1. Install Android Studio + SDK Platforms (API 35) + Build-Tools + Platform-Tools (`adb`) and set `ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk`.
  2. Build web assets & sync: `cd frontend; npm run build; npx cap sync android`.
  3. Build Debug APK: `cd frontend/android; .\gradlew.bat assembleDebug` -> verify `app/build/outputs/apk/debug/app-debug.apk` on device/emulator.
  4. Only after approval & external release keystore creation: build signed `app-release.apk` and verify SHA-256 checksum.

---

## 6. Exact Next Actions Requiring Owner Approval
1. **Supply Staging Firebase Admin Credentials** (`messmate-staging`) to run `node backend/scripts/testStagingBcryptAuth.js --staging-project=messmate-staging --api-key=<key>` cleanly.
2. **Supply Valid Supabase Production Backup/DB Credentials** on an authorized runner to execute verified backup + `migratePostgresToFirestore.js --validate` / `--execute` against production.
3. **Approve Production Deployment** (`git push`, Render backend deploy, Vercel/Firebase Hosting deploy, Firestore/Storage rules deploy) when ready.
4. **Install Android Studio / SDK** on the Windows build machine if you want to compile and test the Capacitor APK.
