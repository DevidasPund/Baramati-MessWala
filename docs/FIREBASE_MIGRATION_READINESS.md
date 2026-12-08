# MessMate — Firebase Migration Readiness

## 1. Current Scaffolding Status
- **Rules & Indexes:** [`firestore.rules`](file:///c:/Users/devid/Downloads/Baramati_MessWala/firestore.rules) (server-only financial/attendance writes, strict customer field allowlist), [`storage.rules`](file:///c:/Users/devid/Downloads/Baramati_MessWala/storage.rules) (customer-scoped private `/payments/{customerId}` and `/invoices/{customerId}`), [`firestore.indexes.json`](file:///c:/Users/devid/Downloads/Baramati_MessWala/firestore.indexes.json), [`firebase.json`](file:///c:/Users/devid/Downloads/Baramati_MessWala/firebase.json) (Emulator Suite ports), and [`.firebaserc`](file:///c:/Users/devid/Downloads/Baramati_MessWala/.firebaserc) (`demo-messmate-local`).
- **Auth Compatibility:** Existing `bcryptjs` `$2a$`/`$2b$` hashes are compatible with Firebase Auth `admin.auth().importUsers(..., { hash: { algorithm: 'BCRYPT' } })` while preserving PostgreSQL UUIDs as Firebase `uid`s and setting `{ role, customerId, staffId }` Custom Claims.

## 2. Migration Script Safety Gaps (Must Fix Before Execution)
- `backend/migrate-supabase-to-firebase.js` currently deletes `doc.password` instead of `doc.passwordHash` and executes immediately whenever `isFirebaseInitialized` is true.
- Required pre-cutover upgrades:
  1. Strip `passwordHash` and `PasswordResetToken.tokenHash` from Firestore exports.
  2. Enforce explicit CLI flags (`--dry-run`, `--validate`, `--emulator`, `--execute`, `--resume`) requiring explicit `--project <ID>` and `--confirm-production` plus a verified `pg_dump` backup before writing to production Firestore.
  3. Run a separate protected Firebase Auth user-import script (`BCRYPT` + Custom Claims).
  4. Reconcile source vs destination counts, FK integrity, decimals (`roundMoney`), and ISO/Timestamp conversions before switching `DB_DRIVER=firestore`.
