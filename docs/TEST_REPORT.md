# MessMate – Test Report (`Baramati Messwala`)

**Branch:** `upgrade-v2`  
**Environment:** Local / Staging (`messmate_staging` PostgreSQL 17 on `127.0.0.1:5433`, `WHATSAPP_ENABLED=false`)

---

## 1. Automated Backend & Integration Suites — **PASSED**
- **`cd backend && npm test`:** **160/160 tests passed** across `15` suites (`fail: 0`, `cancelled: 0`, `skipped: 0`):
  - `billingMath.test.js` (integer-paise billing, leave rebates, advance credit, IST timezone)
  - `customerDashboard.test.js`, `customerIsolation.test.js`, `customerIsolationHttp.test.js`
  - `passwordRecovery.test.js`, `loginFlow.test.js`, `dummyCustomerAuth.test.js`
  - `registrationAndAuthQA.test.js` (22 staging QA scenarios)
  - `securityHardening.test.js` (storage auth, header-only JWT, CORS allowlist, magic-byte validation)
  - `customerApprovalPayment.test.js`, `qrAttendance.test.js`, `whatsappSafety.test.js`
  - `adminDashboardAndReports.test.js` (12 reports + CSV/Excel/PDF exports)
  - `subscriptionPlans.test.js` (strictly ₹1,800 & ₹3,500 canonical plans)
- **`node --test tests/studentRegistration.test.js`:** **3/3 tests passed** (5 compulsory fields, gender/mealType validation, duplicate `409`, mobile+password login `200`).

## 2. Frontend Build & Browser UI QA — **PASSED**
- **`cd frontend && npm run build`:** **PASSED** (`2366` modules transformed, clean bundle, zero leaked secrets in `dist/assets/*.js`).
- **Browser UI QA (`http://localhost:5173/register` & `/login` at `1280x800` & `390x844`):** **PASSED** (5-field student registration, validation errors, Show/Hide password toggle, duplicate mobile `409` banner, zero horizontal overflow, zero console errors).

## 3. Firebase Emulator Security Rules — **PASSED**
- **`test_emulator_rules.mjs` (Firestore + Storage Emulators):** **36/36 security tests passed** (`Customer`, `Staff`, `Admin`, `Unauthenticated`).
- **`testStagingBcryptAuth.js --emulator` (Auth Emulator):** **PASSED** (`BCRYPT` import contract, UUID & Custom Claims preservation).

## 4. Pending / Blocked / Not Tested Items
- **Live Production Website & Render API Smoke Tests:** **PENDING** (awaiting explicit deployment approval).
- **Android APK Build & Physical Device Testing:** **BLOCKED** locally (Android SDK / `sdkmanager` / `adb` / `gradle` are not installed on this build machine).
- **Live Firebase Cloud Messaging (FCM) Physical Device Push Test:** **NOT TESTED** (pending Android SDK & physical device).
