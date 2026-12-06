# MIGRATION_RISK_REGISTER.md

| ID | Risk | Severity | Mitigation |
|---|---|---|---|
| **R1** | Missing Firebase Admin credentials / unauthenticated Firebase CLI blocks live Firestore writes | **High (Active Blocker)** | Built `DB_DRIVER=postgres` (default) / `firestore` toggle + `--dry-run` migration validation; production/staging live writes await service-account credentials. |
| **R2** | Loss of SQL foreign keys could allow orphan subscriptions, payments, or invoice items | **High** | Enforce parent existence checks inside `firestoreAdapter.js` and `migratePostgresToFirestore.js` before writes. |
| **R3** | Duplicate QR attendance scans on concurrent requests | **High** | Use deterministic document ID `${customerId}_${date}_${mealType}` inside `db.runTransaction()`. |
| **R4** | Double payment verification corrupting invoice balance / advance credit | **High** | Check `payment.status === 'PENDING'` atomically inside `db.runTransaction()` before updating `invoices` / `customers`. |
| **R5** | Floating-point precision drift on ₹ currency totals | **Medium** | Round all monetary totals to 2 decimal places (`Math.round(n * 100) / 100`) during migration and calculations. |
| **R6** | Firestore `in` query limit (max 30 values) and missing composite indexes | **Medium** | Chunk batched lookups in groups of 30 and deploy `firestore.indexes.json` before cutover. |
| **R7** | Timezone shifts (UTC vs IST `Asia/Kolkata`) on attendance/menu dates | **Medium** | Preserve ISO UTC timestamps for `DateTime` fields and canonical `YYYY-MM-DD` IST strings for `dateYmd` keys. |
