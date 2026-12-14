# MESSMATE – DATABASE BACKUP, RESTORATION & DISASTER RECOVERY GUIDE

**Business:** Baramati Messwala  
**System:** MessMate Smart Mess & Tiffin Management  
**Developer:** Devidas Pund  

---

## 1. Backup Inventories
The project maintains redundant, timestamped backups across multiple formats:

1. **Local PostgreSQL Plaintext SQL:**
   - File: `backups/messmate_local_backup_20261114.sql` (135 KB)
   - Scope: Complete PostgreSQL schema + all tables, relations, and initial seed records.
2. **Local PostgreSQL Compressed Binary Dump:**
   - File: `backups/messmate_local_backup_20261114.dump` (80 KB)
   - Restoration tool: `pg_restore`.
3. **Structured Entity JSON Snapshots:**
   - Directory: `backups/supabase_export_latest/`
   - Complete consolidations: `backups/supabase_export_latest/messmate_complete_export.json`
   - Scope: Exact relational JSON exports of all 19 database entities.
4. **Pre-Staged Cloud Firestore Payload:**
   - File: `backups/firestore-import-payload.json`
   - Ready for one-click upload to Google Cloud Firestore.

---

## 2. Generating On-Demand Database Backups

### Latest Verified Production Supabase Backup (2026-12-14):
- **Location (outside tracked Git repo):** `C:\Users\devid\Downloads\messmate_backups\messmate_backup_20261214_064727.dump`
- **Source Identity:** `db.kaiimhojwfgefbkiwzkm.supabase.co:5432` (`postgres`, PostgreSQL `17.11`, `TLSv1.2`)
- **Size:** `154,623` bytes (`151.00 KB`)
- **SHA-256:** `8cf3025639dcc5bf7f22096c2314e12c128bbe9c6003ab3e5afac81955563a16`
- **Integrity Check (`pg_restore --list`):** **PASS** (`188` TOC entries, `20` `TABLE DATA` entries; all `19` Firestore migration pipelines / `20` tables validated read-only at `1,327` rows with `0` orphans/duplicates)
- **Isolated Temporary Restore (`messmate_restore_test`, 2026-12-14):** **PASS** (`DROP SCHEMA IF EXISTS public CASCADE;` then `pg_restore.exe --no-owner --no-acl`; `20/20` tables restored with exact `1,327/1,327` record parity, temporary DB dropped afterward). Note: because the backup is scoped `-n public`, always run `DROP SCHEMA IF EXISTS public CASCADE;` on a fresh target DB or pass `--clean --if-exists` to `pg_restore`.

```powershell
# Use a temporary PGPASSFILE (format: hostname:port:database:username:password) with -w;
# never pass passwords on the CLI or commit backups
& "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" -w -n public -U postgres -h db.kaiimhojwfgefbkiwzkm.supabase.co -p 5432 -d postgres -F c -f ..\messmate_backups\messmate_backup_YYYYMMDD_HHMMSS.dump
& "C:\Program Files\PostgreSQL\17\bin\pg_restore.exe" --list ..\messmate_backups\messmate_backup_YYYYMMDD_HHMMSS.dump
```

### Exporting All 19 Relational Entities to JSON:
```powershell
node backend/export-supabase-to-json.js
```
This automatically queries all active tables via Prisma and generates a timestamped archive folder in `backups/supabase_export_<timestamp>/` as well as updating `backups/supabase_export_latest/`.

---

## 3. Restoring PostgreSQL Databases

### Full Restoration into Local or Remote PostgreSQL:
```powershell
psql -U postgres -h localhost -p 5432 -d messmate_db -f backups/messmate_local_backup_20261114.sql
```

### Applying Prisma Schema Synchronizations:
```powershell
cd backend
npx prisma db push
```

---

## 4. Restoring Cloud Firestore Databases
To populate or restore a Cloud Firestore database from the latest snapshot:
```powershell
node backend/migrate-supabase-to-firebase.js
```
The migration script is completely idempotent: it uses Firestore `.set(docData, { merge: true })` keyed by the original record UUIDs, ensuring zero duplicate documents even if executed repeatedly.

---

## 5. Recovery Verification
After restoring, run the automated verification suite to validate all 14 business workflows:
```powershell
node backend/qa-audit-test.js
```
Ensure all tests report `[PASS]` before resuming production counter service.
