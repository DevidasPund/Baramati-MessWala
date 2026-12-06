# BACKUP_VERIFICATION.md

**Verification Timestamp:** 2026-12-06 12:17 IST  
**Policy:** Original local and production PostgreSQL databases were **NOT** deleted, dropped, truncated, or modified.

## 1. Local Staging PostgreSQL Backup
- **Source:** `127.0.0.1:5433/messmate_staging`
- **Backup File:** `backups/local_messmate_staging_20261206_121331.dump` (gitignored)
- **File Size:** `70,115` bytes
- **SHA-256 Checksum:** `1A6E8FFB7BBA120F38C22750FC13ED5E00138263EBF6082F01011021880D8501`
- **Isolated Restore Test:** Restored cleanly into temporary DB `messmate_staging_restore_test` via `pg_restore`, verified row counts (`Customer=2, SubscriptionPlan=3, Subscription=2, Invoice=1`), then dropped temporary test DB.
- **Status:** **VERIFIED PASS**

## 2. Production Supabase PostgreSQL Backup
- **Source:** Production Supabase PostgreSQL (via sanitized `DIRECT_URL` with `?sslmode=require`, zero credentials logged)
- **Backup File:** `backups/prod_supabase_20261206_121442.dump` (gitignored)
- **File Size:** `530,899` bytes
- **SHA-256 Checksum:** `1916E0894539FBD59885BC2029D7D744D45D3D9945F040616D9227E958AD02D1`
- **Isolated Restore Test:** Restored `--schema=public --no-owner --no-acl` into temporary DB `messmate_prod_restore_test` via `pg_restore` (note: full Supabase system extensions like `supabase_vault` are Supabase-managed and excluded cleanly via `--schema=public`), verified row counts (`User=47, Customer=45, SubscriptionPlan=8, Subscription=28, Attendance=60, Invoice=60, Payment=48`), then dropped temporary test DB.
- **Status:** **VERIFIED PASS**
