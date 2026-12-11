# MessMate – Test Report (`Baramati Messwala`)

**Branch:** `upgrade-v2`  
**Environment:** Local / Staging (`messmate_staging` PostgreSQL 17 on `127.0.0.1:5433`, `WHATSAPP_ENABLED=false`)

---

## 1. Status Matrix (`READY` / `PENDING` / `BLOCKED` / `NOT TESTED`)

| Area | Status | Evidence & Notes |
| :--- | :--- | :--- |
| **Backend Automated Suites (`npm test`)** | **READY** | **160/160 passed** across `15` suites (`fail: 0`, `cancelled: 0`, `skipped: 0`). |
| **Student Registration & Mobile Login (`studentRegistration.test.js`)** | **READY** | **3/3 passed** (5 compulsory fields, Male/Female & One Time/Two Times validation, duplicate `409`, mobile+password login `200`). |
| **Frontend Production Build (`vite build`)** | **READY** | **PASSED** (`2376` modules transformed, zero leaked secrets in `dist/assets/*.js`). |
| **Browser UI QA (`/register` & `/login` desktop + mobile)** | **READY** | **PASSED** at `1280x800` and `390x844` (zero horizontal overflow, zero console errors). |
| **Firebase Emulator Security Rules (`firestore` + `storage`)** | **READY** | **36/36 passed** (`Customer`, `Staff`, `Admin`, `Unauthenticated`). |
| **Firebase Auth Emulator (`BCRYPT` import contract)** | **READY (Emulator)** | `testStagingBcryptAuth.js --emulator` passed (`UUID` + `Custom Claims` preserved). Live `signInWithPassword` `BCRYPT` **PENDING** staging project credentials. |
| **Isolated DB Backup Restoration (`pg_restore`)** | **READY** | Verified restore of `local_messmate_staging_20261206_121331.dump` into `messmate_restore_verify` (`20` FKs, `48` unique constraints, `79` indexes, `22` `Decimal(10,2)` cols). |
| **Capacitor Android Project Scaffolding (`frontend/android/`)** | **READY** | Installed `@capacitor/*`, configured `in.baramatimesswala.messmate`, `AndroidManifest.xml` hardened (`CAMERA`, `POST_NOTIFICATIONS`, `ACCESS_NETWORK_STATE`, `usesCleartextTraffic="false"`), icons/splashes synced. |
| **Android Debug & Signed Release APK Build** | **BLOCKED** | Android Studio, Android SDK (`ANDROID_HOME`), `adb`, and Gradle wrapper cache (`gradle-9.8.2-all`) are not installed on this Windows machine (Java Temurin `25.0.4.1` is present). |
| **Android Device Tests (12-item Mobile Suite + FCM Push)** | **NOT TESTED** | Pending Android SDK installation, Debug APK build, `google-services.json`, and physical Android device / emulator. |
| **Live Production Deployment (Render + Firebase Hosting)** | **PENDING** | Awaiting explicit owner approval for GitHub push, Render deploy, and Firebase Hosting deploy. |
