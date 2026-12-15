# MessMate — PostgreSQL 17 Backup & Restore Guide (Windows)

**Application:** MessMate – Smart Mess & Tiffin Management System (`Baramati Messwala`)  
**Database Engine:** PostgreSQL 17 (Local / Staging & Supabase PostgreSQL)  
**Scripts:** [`scripts/backup-postgres.ps1`](scripts/backup-postgres.ps1) & [`scripts/restore-postgres.ps1`](scripts/restore-postgres.ps1)

---

## 1. Prerequisites & PostgreSQL Client Installation (Windows)

1. Install **PostgreSQL 17** client tools (`pg_dump.exe`, `pg_restore.exe`, `psql.exe`):
   - **Option A (`winget` in PowerShell or CMD):**
     ```powershell
     winget install PostgreSQL.PostgreSQL.17
     ```
   - **Option B:** Download the PostgreSQL 17 Windows installer from postgresql.org (Command Line Tools component is sufficient).
2. Verify tools are installed (PowerShell):
   ```powershell
   & "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" --version
   & "C:\Program Files\PostgreSQL\17\bin\pg_restore.exe" --version
   ```
   > **Note:** Both MessMate scripts auto-discover `C:\Program Files\PostgreSQL\*\bin` even if PostgreSQL is not added to `PATH`, or you can pass `-PgBinDir "C:\Program Files\PostgreSQL\17\bin"`.

---

## 2. Environment-Variable Setup (No Hardcoded Secrets)

Never put database passwords inside scripts, Task Scheduler arguments, or Git-tracked files. Supply the PostgreSQL URI via environment variables:

### PowerShell (Current Session)
```powershell
$env:BACKUP_DATABASE_URL = "postgresql://postgres:[PASSWORD]@127.0.0.1:5433/messmate_staging"
```

### Windows CMD (Current Session)
```cmd
set BACKUP_DATABASE_URL=postgresql://postgres:[PASSWORD]@127.0.0.1:5433/messmate_staging
```

### Credential Protection
- Both scripts parse `BACKUP_DATABASE_URL` / `RESTORE_DATABASE_URL` in memory and write a temporary `PGPASSFILE` (`%TEMP%\messmate_pgpass_*.pgpass`) that is deleted inside a `finally` block immediately after execution.
- Passwords and complete connection URIs are never printed to stdout, stderr, or log files.
- Always include `?sslmode=require` when connecting to Supabase PostgreSQL.

---

## 3. Manual Backup Commands (`pg_dump -Fc`)

MessMate uses **PostgreSQL custom-format archives (`-Fc`)** (`messmate_<env>_<yyyyMMdd_HHmmss>.dump`), which support selective table restores, compression, and `pg_restore --list` validation. (`mysqldump` is never used.)

### Local / Staging Backup (PowerShell)
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\backup-postgres.ps1 `
  -ConnectionEnvVar BACKUP_DATABASE_URL `
  -Environment staging `
  -BackupDir .\backups\postgres `
  -RetentionDays 14
```

### Windows CMD Example
```cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\backup-postgres.ps1 -ConnectionEnvVar BACKUP_DATABASE_URL -Environment staging -BackupDir backups\postgres -RetentionDays 14
```

### Dry-Run Backup & Retention Preview
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\backup-postgres.ps1 `
  -ConnectionEnvVar BACKUP_DATABASE_URL `
  -Environment staging `
  -BackupDir .\backups\postgres `
  -RetentionDays 14 `
  -DryRun
```

### Production Backup Guard
Connecting to the production Supabase host (`kaiimhojwfgefbkiwzkm.supabase.co`) or using `-Environment production` is **blocked by default**. Only run when explicitly authorized with `-AllowProductionBackup`:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\backup-postgres.ps1 `
  -ConnectionEnvVar PROD_DIRECT_URL `
  -Environment production `
  -AllowProductionBackup `
  -RetentionDays 30
```

---

## 4. Backup Naming & Retention Policy

- **Naming format:** `messmate_<env>_<yyyyMMdd_HHmmss>.dump` (e.g. `messmate_staging_20261215_165000.dump`).
- **Retention behavior:**
  - Keeps `-RetentionDays` days of `.dump` backups inside `-BackupDir`.
  - Deletes **only** `*.dump` files directly inside the resolved `-BackupDir` (verified parent path match).
  - **Safety floor:** Never deletes the newest remaining backup—even if it is older than `-RetentionDays`—so at least 1 backup always remains.
  - Use `-DryRun` to preview deletions safely without removing any files.

---

## 5. Windows Task Scheduler Configuration

To run automated daily staging/local backups at 02:00 AM without embedding passwords in the scheduled command, configure `BACKUP_DATABASE_URL` in a protected Windows user environment variable (or load from a secured user-only `.env` file outside Git), then create the scheduled task:

### Windows CMD / PowerShell (`schtasks`)
```cmd
schtasks /Create /TN "MessMate-Postgres-Daily-Backup" /SC DAILY /ST 02:00 /TR "powershell.exe -NoProfile -ExecutionPolicy Bypass -File \"C:\Users\devid\Downloads\Baramati_MessWala\scripts\backup-postgres.ps1\" -Environment staging -BackupDir \"C:\MessMateBackups\postgres\" -RetentionDays 14" /F
```

To test the scheduled task manually:
```cmd
schtasks /Run /TN "MessMate-Postgres-Daily-Backup"
```

---

## 6. Archive Validation Checklist

Before trusting any backup archive, verify **both** file integrity and contents:

1. **Confirm file exists and is non-empty:**
   ```powershell
   Get-Item .\backups\postgres\messmate_staging_*.dump | Select-Object Name, Length, LastWriteTime
   ```
2. **Inspect archive Table of Contents with `pg_restore --list`:**
   ```powershell
   & "C:\Program Files\PostgreSQL\17\bin\pg_restore.exe" --list .\backups\postgres\<backup_file>.dump
   ```
   Verify expected tables (`User`, `Customer`, `SubscriptionPlan`, `Subscription`, `Attendance`, `Invoice`, `Payment`, `BusinessSettings`, `_prisma_migrations`) appear cleanly with zero read errors.

---

## 7. Safe Restore Procedure (Staging First)

> [!CAUTION]
> - **Never** restore over an existing populated database using `--clean` or `--create` by default.
> - **Always** restore into a **new, empty staging database** first and verify data before any production action.

### Step 1: Create a New Empty Disposable Database
```powershell
& "C:\Program Files\PostgreSQL\17\bin\createdb.exe" -h 127.0.0.1 -p 5433 -U postgres messmate_restore_verify
```

### Step 2: Run Safe Restore (Dry-Run First, Then Execute)
```powershell
$env:RESTORE_DATABASE_URL = "postgresql://postgres:[PASSWORD]@127.0.0.1:5433/messmate_restore_verify"

# Dry-run check (validates archive and database confirmation)
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\restore-postgres.ps1 `
  -BackupFile .\backups\postgres\<backup_file>.dump `
  -TargetEnv staging `
  -ConfirmTargetDatabase messmate_restore_verify `
  -DryRun

# Execute restore into the empty staging database (uses --no-owner --no-privileges --exit-on-error)
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\restore-postgres.ps1 `
  -BackupFile .\backups\postgres\<backup_file>.dump `
  -TargetEnv staging `
  -ConfirmTargetDatabase messmate_restore_verify
```

### Step 3: Verify Extensions, Roles, Permissions, Schema, Data & Prisma Compatibility
Run verification SQL via `psql`:
```sql
-- 1. Check installed extensions & table count
SELECT extname, extversion FROM pg_extension ORDER BY extname;
SELECT count(*) AS public_tables FROM information_schema.tables WHERE table_schema = 'public';

-- 2. Compare core MessMate record counts
SELECT 'User' AS tbl, count(*) FROM "User"
UNION ALL SELECT 'Customer', count(*) FROM "Customer"
UNION ALL SELECT 'SubscriptionPlan', count(*) FROM "SubscriptionPlan"
UNION ALL SELECT 'Subscription', count(*) FROM "Subscription"
UNION ALL SELECT 'Attendance', count(*) FROM "Attendance"
UNION ALL SELECT 'Invoice', count(*) FROM "Invoice"
UNION ALL SELECT 'Payment', count(*) FROM "Payment";

-- 3. Check foreign-key / orphan integrity (all counts must be 0)
SELECT count(*) AS orphan_customers FROM "Customer" c LEFT JOIN "User" u ON u."id" = c."userId" WHERE u."id" IS NULL;
SELECT count(*) AS orphan_subscriptions FROM "Subscription" s LEFT JOIN "Customer" c ON c."id" = s."customerId" WHERE c."id" IS NULL;
SELECT count(*) AS orphan_invoices FROM "Invoice" i LEFT JOIN "Customer" c ON c."id" = i."customerId" WHERE c."id" IS NULL;
```

Then verify **Prisma & Backend App Connectivity** against the restored staging DB:
```powershell
cd backend
$env:DATABASE_URL = "postgresql://postgres:[PASSWORD]@127.0.0.1:5433/messmate_restore_verify"
$env:DIRECT_URL = $env:DATABASE_URL
npx prisma migrate status
```
Start the backend in staging mode and verify `GET /api/health` returns `200` (`"status": "healthy"`, `"database": { "status": "connected" }`).

### Step 4: Production Recovery Precautions
1. Take a fresh safety backup of production before any recovery operation.
2. Put Render backend in maintenance / pause traffic so concurrent writes stop.
3. Prefer restoring into a **fresh Supabase database/branch** or verified clean target first.
4. `restore-postgres.ps1` refuses production unless BOTH `-AllowProductionRestore` and `-ProductionConfirmPhrase "RESTORE PRODUCTION BARAMATI MESSWALA"` are explicitly supplied, alongside exact `-ConfirmTargetDatabase`.

---

## 8. Security & Off-Device Storage Recommendations

- **Git exclusions:** `.gitignore` blocks `backups/`, `backend/backups/`, `*.dump`, `*.pgdump`, `*.bak`, `*.pgpass`, `*.sql` (preserving `migrations/**/*.sql`), and `.env*`. Never commit dumps or credentials.
- **Encryption at rest:** Store local backups on a **BitLocker-encrypted** Windows volume, or encrypt archives before archiving off-device using 7-Zip AES-256 or GPG:
  ```cmd
  7z a -t7z -mhe=on -p messmate_backup_encrypted.7z backups\postgres\<backup_file>.dump
  ```
- **Off-device backup storage:** Copy encrypted archives manually (never automatically unencrypted) to an encrypted external drive or restricted private object store with MFA + IAM least privilege.
- **Data privacy:** Never print customer PII or database records in CI/test logs.
