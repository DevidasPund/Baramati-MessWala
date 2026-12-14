# MessMate — Pre-Launch Production Checklist

**Branch:** `upgrade-v2`  
**Audit Reference:** [FINAL_PRODUCTION_AUDIT.md](FINAL_PRODUCTION_AUDIT.md)

| # | Check | Status | Notes |
| :--- | :--- | :--- | :--- |
| 1 | Git branch clean, no secrets/backups tracked | **PASS** | Verified via `git ls-files` and `.gitignore` |
| 2 | Backend regression suite (16 suites + migration pipelines + auth) | **PASS** | `173/173` passed against `127.0.0.1:5433/messmate_staging` |
| 3 | Canonical two-plan enforcement (`₹1,800` / `₹3,500`) | **PASS** | Verified in `subscriptionPlans.test.js` |
| 4 | Firestore & Storage emulator security rules | **PASS** | `53/53` passed (`dashboardSummaries`, `foodMenu`, `dailyDabbas`, `messQrSessions` scoped, client writes denied) |
| 5 | Firestore adapter summary transactions & reconciliation | **PASS** | `6/6` passed (`recordAttendanceAtomic`, `verifyPaymentAtomic`, `activateSubscriptionAtomic`, reconciliation) |
| 6 | Environment project-ID isolation & graceful shutdown | **PASS** | Verified in `envValidation.js` and `server.js` |
| 7 | Frontend Vite production build & PWA Service Worker safety | **PASS** | `2379` modules built cleanly; `sw.js` skips `/api`, `/uploads`, non-GET |
| 8 | Postgres -> Firestore migration pipeline (Emulator) | **PASS** | `migratePostgresToFirestore.js` `--dry-run`, `--validate`, `--emulator` passed (`0` errors) |
| 9 | Staging BCRYPT Auth & Custom Claims (Emulator) | **PASS** | `testStagingBcryptAuth.js --emulator` & `importUsersToFirebaseAuth.js --emulator --synthetic` passed |
| 10 | Live `messmate-staging` Firebase Admin Auth & BCRYPT verification | **PASS** | Verified via `GOOGLE_APPLICATION_CREDENTIALS` (`listUsers`, `signInWithPassword`, Custom Claims) |
| 11 | Live Supabase backup (`pg_dump`), isolated restore & `--validate` | **PASS** | Backup `151.00 KB` (`188` TOC entries), isolated `pg_restore` (`20/20` tables, `1,327/1,327` rows), and `1,327` `--validate` rows (`0` orphans/dups); sync `DIRECT_URL` before Prisma direct ops |
| 12 | Android Debug/Release APK build & device QA | **BLOCKED / NOT TESTED** | Android Studio, Android SDK, `adb`, and `ANDROID_HOME` missing |
| 13 | Render, Vercel & Firebase deployment + DNS cutover | **REQUIRES APPROVAL** | Configs ready; awaiting explicit owner approval |
