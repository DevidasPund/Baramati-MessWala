# MessMate – Database Backup Report

## 1. Local PostgreSQL Backup (`messmate_staging` @ `127.0.0.1:5433`) — **VERIFIED**
- **File Path:** `backups/local_messmate_staging_precleanup_2026-12-11T14-21-58-683Z.dump`
- **Format:** PostgreSQL Custom Archive (`pg_dump -Fc`)
- **Size:** `79,805` bytes
- **SHA-256:** `4adef2055d719798071da479e46278f975c5f3ee834cbb9e3d6ae41e8d818a7c`
- **TOC Check (`pg_restore --list`):** Passed
- **Isolated Restore Test (`messmate_restore_verify`):** Passed (`users: 7`, `customers: 4` restored cleanly, then temporary DB dropped)
- **Prior Local Backup Preserved:** `backups/local_messmate_staging_20261206_121331.dump` (not overwritten)

## 2. Supabase PostgreSQL Backup (`kaiimhojwfgefbkiwzkm`) — **BLOCKED**
- **Status:** Cannot run `pg_dump` remotely until valid Supabase `DATABASE_URL` / `DIRECT_URL` credentials are configured locally in `backend/.env`.
- **Latest Verified Local Supabase Snapshot:** `backups/supabase_export_latest/messmate_complete_export.json` (`exportedAt: 2026-11-14T11:42:32.095Z`).
