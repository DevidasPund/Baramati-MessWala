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

---

## 7. Production Environment Variables on Render

Ensure the following environment variables are set in the Render Dashboard (**Environment Settings** for `messmate-backend`):

| Variable | Required | Description | Example / Recommended Value |
|---|---|---|---|
| `NODE_ENV` | Yes | Environment mode | `production` |
| `FRONTEND_URL` | **Yes (Fatal if missing)** | URL of the frontend for generating reset links & CORS | `https://baramati-messwala.onrender.com` |
| `PORT` | Yes | Port assigned by Render | `10000` (or leave default) |
| `DATABASE_URL` | Yes | Connection string to Supabase PostgreSQL (pooler) | `postgresql://postgres:[PASSWORD]@aws-0-ap-northeast-1.pooler.supabase.com:6543/postgres?sslmode=require` |
| `DIRECT_URL` | Yes | Direct connection string for Prisma migrations | `postgresql://postgres:[PASSWORD]@db.kaiimhojwfgefbkiwzkm.supabase.co:5432/postgres?sslmode=require` |
| `JWT_SECRET` | Yes | Secret key for signing customer & admin JWT tokens | Minimum 32-character random string |
| `EMAIL_PROVIDER` | No | HTTPS transactional email provider (`resend` or `brevo`) | `resend` (default) |
| `EMAIL_API_KEY` | Optional | API Key for Resend or Brevo (no SMTP required) | `re_123456789...` or `xkeysib-...` |
| `EMAIL_FROM` | Optional | Verified sender email address | `Baramati Messwala <onboarding@resend.dev>` or `Baramati Messwala <noreply@baramatimesswala.com>` |
| `WHATSAPP_ENABLED` | No (Default `false`) | Toggle for Meta WhatsApp Cloud API | `false` (keep disabled until template approved) |
| `WHATSAPP_ACCESS_TOKEN` | Optional | Meta WhatsApp Business System User Access Token | Meta Developer Portal |
| `WHATSAPP_PHONE_NUMBER_ID` | Optional | Meta WhatsApp Phone Number ID | Meta Developer Portal |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | Optional | Meta WhatsApp Business Account ID | Meta Developer Portal |
| `WHATSAPP_RESET_TEMPLATE` | Optional | Name of approved Meta utility template | `messmate_password_reset` |
| `WHATSAPP_TEMPLATE_LANG` | Optional | Language code of approved template | `mr` (Marathi) or `en_US` |

> [!NOTE]
> **Delivery Hierarchy**: When a customer requests password recovery:
> 1. If the customer has an email and `EMAIL_API_KEY` is configured, an HTTPS transactional email is sent first.
> 2. Otherwise, if `WHATSAPP_ENABLED=true` and tokens are set, an approved WhatsApp template message is dispatched.
> 3. If neither provider is active, the system shows an honest notice directing the customer to contact the mess owner directly via WhatsApp/phone.

---

## 8. Meta WhatsApp Template Approval Procedure

Meta WhatsApp Cloud API **strictly prohibits** sending free-form text (`type: 'text'`) for business-initiated notifications. Password recovery messages sent to customers who have not messaged the business within the last 24 hours **must use a pre-approved Meta Template Message (`type: 'template'`)**.

### Required Template Configuration in Meta Business Manager:
1. Navigate to: **Meta for Developers -> Your App -> WhatsApp -> Message Templates -> Create Template**.
2. **Category**: `Utility` (or `Authentication`).
3. **Template Name**: `messmate_password_reset` (matches `WHATSAPP_RESET_TEMPLATE`).
4. **Language**: `Marathi` (mr) and/or `English (US)` (en_US).
5. **Header**: None.
6. **Body Text**:
   ```text
   नमस्कार {{1}},
   आपल्या बारामतीचा डबेवाला खात्याचा पासवर्ड / पिन रीसेट करण्यासाठी खालील बटणावर क्लिक करा.
   ही लिंक {{2}} मिनिटांसाठी वैध आहे. जर ही विनंती आपण केली नसेल तर दुर्लक्ष करा.
   ```
   - Variable `{{1}}`: Customer Name (e.g. `Rahul Patil`).
   - Variable `{{2}}`: Validity duration in minutes (e.g. `15`).
7. **Button**:
   - **Type**: `Dynamic URL`.
   - **Button Text**: `नवीन पासवर्ड सेट करा`.
   - **Website URL**: `https://baramati-messwala.onrender.com/reset-password?token={{1}}`.
   - Variable `{{1}}`: Raw 32-byte reset token.
8. **Submit for Review**: Meta typically auto-approves utility templates within 5 to 60 minutes.
9. **Production Activation**:
   Once approved by Meta, set `WHATSAPP_ENABLED=true` in Render environment variables. The codebase already implements the template call (`type: 'template'`, name: `messmate_password_reset`, parameters: name, duration, button URL token).

---

## 9. Owner Operations Cron Schedules (Asia/Kolkata)

All background jobs run in `Asia/Kolkata` timezone protected by PostgreSQL advisory locks and database-backed deduplication so multiple instances never emit duplicate notifications:

| Job | Schedule (IST) | Function | Lock / Dedup |
|---|---|---|---|
| Auto-Expire Subscriptions | `00:05 IST` (`5 0 * * *`) | `runAutoExpireJob()` | Advisory lock `800002` + idempotent `updateMany` |
| Nightly Database Backup | `02:00 IST` (`0 2 * * *`) | `runNightlyBackupJob()` | Advisory lock `800003` + validates archive before retaining newest 14 backups |
| Subscription Expiry Reminders | `08:00 IST` (`0 8 * * *`) | `runExpiryRemindersJob()` | Advisory lock `800001` + `Notification` (`subscriptionId` + `thresholdDays` `3`/`1`, retries failed attempts) |
| Nightly Owner Operations Summary | `21:30 IST` (`30 21 * * *`) | `runNightlySummaryJob()` | Advisory lock `800004` + `AuditLog` (`NIGHTLY_OWNER_SUMMARY_SENT` per IST day) |

Set `ENABLE_CRON_JOBS=false` to disable background scheduling in test or ephemeral scripts.

---

## 10. Uptime Monitoring Setup (UptimeRobot)

Configure an external HTTP uptime monitor so Render cold starts and downtime alerts are detected immediately:

- **Monitor Type:** `HTTP(s)`
- **Friendly Name:** `MessMate Backend API Ping`
- **URL:** `https://baramati-messwala.onrender.com/api/ping`
  - Uses lightweight `GET /api/ping` returning `{ "ok": true }` (HTTP `200`) with zero database queries so PostgreSQL connection pools are never awakened or exhausted by monitoring polls.
  - Keep `GET /api/health` reserved for live database + Firebase diagnostics.
- **Monitoring Interval:** Every **5 minutes**
- **Alert Contacts:** Configure Owner Email (`OWNER_EMAIL`) and SMS/WhatsApp/App push notifications on downtime events.
- **Admin Monitoring Endpoints (Requires `ADMIN` / `SUPER_ADMIN` JWT):**
  - `GET /api/admin/daily-summary` — Today's served vs expected meals, collections split by Cash/UPI/Bank Transfer, dues, 3-day expiries, registrations, and tomorrow's ration estimate.
  - `GET /api/admin/backup-status` — Latest backup timestamp, file size, format validation status, and retained backup count (`14` max).
