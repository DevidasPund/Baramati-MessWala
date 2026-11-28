# MessMate Production Deployment & Database Migration Runbook

**Project**: MessMate – बारामतीचा डबेवाला  
**Release**: `upgrade-v2` Production Go-Live  
**Target Environment**: Render Web Service + Supabase PostgreSQL (`db.kaiimhojwfgefbkiwzkm.supabase.co`)  
**Safety Status**: Live Production Safety Verified (1,127+ Live Customers)

---

## 1. Pre-Deployment Safety Rules & Context

1. **Database Baseline History**:
   - The production database was initially provisioned with `prisma db push`.
   - The `_prisma_migrations` table was NOT created previously on `main`.
   - Therefore, automatic `prisma migrate deploy` during build was **intentionally removed** from `render.yaml` and `backend/package.json` to prevent accidental database resets or failed schema locks.
2. **Never execute migrations without a fresh backup**.
3. **Always verify the DATABASE_URL host** matches `db.kaiimhojwfgefbkiwzkm.supabase.co` before running manual production operations.

---

## 2. Step-by-Step Production Migration Procedure

Follow these manual steps in exact chronological order:

### STEP 1: Create Full Production Backup
Before touching the database, trigger a complete backup of all 1,127+ records:

```bash
# Option A: Via Admin API (Recommended)
curl -X POST https://messmate-backend.onrender.com/api/admin/backup/now \
  -H "Authorization: Bearer <ADMIN_JWT_TOKEN>"

# Option B: Via Backend CLI on Render Shell or Local with Production Credentials
node -e "
import('./backend/src/utils/backupService.js').then(m => m.performDatabaseBackup('PRE_UPGRADE_V2_MIGRATION'));
"
```
**Verification**:
- Verify backup JSON created in `backend/backups/`.
- Verify backup uploaded to Supabase Storage private bucket `database-backups/nightly/`.
- Download a local copy of this backup to your computer as an offsite snapshot.

---

### STEP 2: Baseline Existing Production Schema
Because production was originally created with `prisma db push`, Prisma needs to record that existing base tables already exist:

```bash
# Set production DIRECT_URL or DATABASE_URL
export DATABASE_URL="postgresql://postgres:[PROD_PASSWORD]@db.kaiimhojwfgefbkiwzkm.supabase.co:5432/postgres?sslmode=require"

# Mark the upgrade migration as ready or baseline
npx prisma migrate resolve --applied 20261125_upgrade_v2_advance_and_security
```

*Note*: If the table columns (`advanceBalance`, `deliveryRoute`, `idempotencyKey`) have not yet been applied, proceed directly to Step 3.

---

### STEP 3: Execute Safe Production Migration
Apply the idempotent migration SQL:

```bash
# Run safe migration deploy
npx prisma migrate deploy
```

#### SQL Executed by Migration:
```sql
-- 1. AlterTable Customer: Add advance balance and delivery route
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "advanceBalance" DECIMAL(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "deliveryRoute" TEXT;

-- 2. AlterTable Customer: Drop legacy plain-text initialPin column
ALTER TABLE "Customer" DROP COLUMN IF EXISTS "initialPin";

-- 3. AlterTable Payment: Add idempotencyKey for duplicate payment prevention
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;

-- 4. CreateIndex: Unique constraint on Payment.idempotencyKey
CREATE UNIQUE INDEX IF NOT EXISTS "Payment_idempotencyKey_key" ON "Payment"("idempotencyKey");
```

---

### STEP 4: Post-Migration Live Verification
Run verification queries against the production database to confirm zero regressions:

```bash
node -e "
import prisma from './backend/src/config/db.js';
async function verify() {
  const customerCount = await prisma.customer.count();
  const paymentCount = await prisma.payment.count();
  console.log('✅ Live Customer Count:', customerCount);
  console.log('✅ Live Payment Count:', paymentCount);
  
  // Verify columns exist and are queryable
  const sample = await prisma.customer.findFirst({ select: { id: true, advanceBalance: true, deliveryRoute: true } });
  console.log('✅ Sample Customer with new columns:', sample);
}
verify().finally(() => prisma.\$disconnect());
"
```

---

## 3. Rollback Plan

If any critical issue arises during deployment:

### Rollback Step 1: Revert Schema Changes
Execute the following rollback SQL in the Supabase SQL Editor:

```sql
-- Drop index and idempotencyKey column from Payment
DROP INDEX IF EXISTS "Payment_idempotencyKey_key";
ALTER TABLE "Payment" DROP COLUMN IF EXISTS "idempotencyKey";

-- Drop new columns from Customer
ALTER TABLE "Customer" DROP COLUMN IF EXISTS "advanceBalance";
ALTER TABLE "Customer" DROP COLUMN IF EXISTS "deliveryRoute";
```

### Rollback Step 2: Restore Data from Pre-Migration Backup (if needed)
If data corruption occurred:
```bash
node backend/scripts/restoreDatabase.js backend/backups/backup-PRE_UPGRADE_V2_MIGRATION.json
```

### Rollback Step 3: Revert Web Service to `main` Branch
In the Render dashboard:
- Switch the Git branch back to `main`.
- Trigger manual deployment.

---

## 4. Hosting Reliability & Supabase Free-Tier Sleep Prevention

Render Web Service and Supabase free-tier databases may pause after periods of inactivity.

### Active Health Check Endpoint
- The backend provides a lightweight health check at:
  `GET https://messmate-backend.onrender.com/api/health`
- This endpoint runs `SELECT 1 as live_check;` on the live database.
- It returns HTTP 200 with database latency (`connected`, ~25-45ms).

### Automated 10-Minute Ping Setup (Free via cron-job.org)
To keep the server awake and prevent Supabase from pausing:
1. Register a free account at [cron-job.org](https://cron-job.org).
2. Create a new Cronjob:
   - **Title**: `MessMate Backend & Supabase Keep-Alive`
   - **URL**: `https://messmate-backend.onrender.com/api/health`
   - **Execution Schedule**: Every 10 minutes (`*/10 * * * *`)
   - **Request Method**: `GET`
   - **Expected Status**: `200`
   - **Notification on Failure**: Enabled (sends email alert if down)

---

## 5. Storage Hygiene: Zero Persistent Disk State

- Render containers are ephemeral: local disk storage is wiped on every deploy or restart.
- **Verification**:
  - All file uploads (dabba photos, QR codes, meal images) are uploaded to permanent Supabase Storage (`storageService`).
  - All database backup JSONs are uploaded to the private Supabase Storage bucket `database-backups`.
  - Only temporary files exist in `/tmp` and ephemeral `uploads/`. No permanent business data is stored on server disk.

---

## 6. Weekly Backup Reminder Note

> [!IMPORTANT]
> **Weekly Backup Hygiene Routine**
> - The backend runs an automated nightly database backup cron job at **02:00 AM IST** every day.
> - Backups are automatically stored in the private Supabase bucket: `database-backups/nightly/`.
> - **Action for Owner/Admin every Sunday**:
>   1. Log into Admin Dashboard -> Settings -> Database Backups.
>   2. Download the latest `.json` backup file to external offline storage (Google Drive, external SSD).
>   3. Verify that the file size is non-zero and JSON parses cleanly.
