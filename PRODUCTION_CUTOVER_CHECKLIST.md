# PRODUCTION_CUTOVER_CHECKLIST.md (Phases 9–11)

> [!CAUTION]
> **Approval-Gated Only.** Do NOT execute production migration, cutover, or PostgreSQL deletion without explicit user authorization.

## Phase 9 — Pre-Production Migration Checklist
- [x] Full Supabase PostgreSQL backup taken & isolated restore verified (`BACKUP_VERIFICATION.md`).
- [x] Idempotent migration script built & `--dry-run` verified (`backend/scripts/migratePostgresToFirestore.js`).
- [ ] Configure Firebase Admin SDK credentials (`FIREBASE_SERVICE_ACCOUNT_KEY` or `FIREBASE_PROJECT_ID`/`FIREBASE_CLIENT_EMAIL`/`FIREBASE_PRIVATE_KEY`) in staging and production environments.
- [ ] Run Phase 7 live staging Firestore migration & Phase 8 20-point functional suite against staging Firestore.
- [ ] Deploy Firestore composite indexes (`firebase deploy --only firestore:indexes`) and security rules (`firestore.rules`).
- [ ] Schedule a 5-minute maintenance write-freeze window on Render backend (`DB_DRIVER=postgres`).

## Phase 10 — Controlled Cutover & Rollback Plan
1. **Take Fresh Backup:** Run `pg_dump` on Supabase immediately before freeze.
2. **Migrate Data:** Execute `node backend/scripts/migratePostgresToFirestore.js` against production Supabase → production Firestore.
3. **Reconcile Counts & Totals:** Compare `sourceCount === migratedCount`, `failedCount === 0`, total `invoices.balanceDue`, and `payments.amount` sums.
4. **Cutover Config:** Switch `DB_DRIVER=firestore` in Render environment and restart backend service.
5. **Smoke Test Live APIs:** Admin login, Customer login, QR scan, Payment submission/verification.
6. **Instant Rollback:** If any anomaly occurs, revert `DB_DRIVER=postgres` and restart Render backend (PostgreSQL remains untouched & intact).

## Phase 11 — Database Retirement Checklist (Strictly Approval-Gated)
Do **NOT** delete local PostgreSQL or Supabase PostgreSQL until ALL items below are signed off:
- [ ] Verified backups & restore tests complete.
- [ ] Production Firestore migration & business totals reconciled.
- [ ] All 20 functional workflows pass in production.
- [ ] 7-day rollback observation window completed with zero Firestore incidents.
- [ ] Explicit final written approval from project owner.
