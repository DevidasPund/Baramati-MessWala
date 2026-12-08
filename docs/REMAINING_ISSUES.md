# MessMate — Remaining Issues & Open Blockers

1. **Branch Divergence (`upgrade-v2` vs `hardening/production-verification`):**
   - Current workspace checkout is `upgrade-v2` (`db1879f`), whereas security hardening, payment-before-approval enforcement, QR duplicate-scan fixes, WhatsApp test isolation, 12-report engine, and canonical 2-plan enforcement reside on `hardening/production-verification` (`c21121f`).
2. **Firebase Migration Scripts (`passwordHash` & Safety Gates):**
   - `backend/migrate-supabase-to-firebase.js` (line 79) deletes `transformed.password` instead of `passwordHash`, and `backend/scripts/migratePostgresToFirestore.js` (line 33) copies `passwordHash` into Firestore `users`. Both lack `--validate`, `--emulator`, `--execute`, and `--resume` safety gates.
3. **Cloud Functions v2 Packaging (`functions/index.js`):**
   - Imports `../backend/src/app.js` outside `functions/`, uses `cors: true` on `onRequest`, and does not yet export dedicated `onSchedule` (`Asia/Kolkata`) cron functions.
4. **Firebase Emulator Suite Verification:**
   - Emulator JAR download (`cloud-firestore-emulator-v1.22.0.jar`) timed out/stalled in this environment; emulator rules & integration tests remain **BLOCKED** until JARs finish caching.
5. **Untested Dependencies / Audit Advisories:**
   - Backend `xlsx` has a high-severity advisory (mitigated: outbound `.xlsx` export only, no untrusted file parsing). Frontend `firebase`, `react-router-dom`, and `zod` have advisories requiring breaking major upgrades.
