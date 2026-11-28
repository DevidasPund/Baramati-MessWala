# MessMate – Staging Environment Setup Guide

**Project**: MessMate – बारामतीचा डबेवाला  
**Branch**: `upgrade-v2`  
**Purpose**: Complete operational guide for provisioning an isolated staging environment using a separate Supabase database and separate Render web service, without exposing or touching live production data.

---

## 1. Overview & Architecture

```
+------------------------------------+       +------------------------------------+
|         PRODUCTION CLUSTER         |       |          STAGING CLUSTER           |
|                                    |       |                                    |
| Render Service: messmate-backend   |       | Render Service: messmate-staging   |
| Branch: main                       |       | Branch: upgrade-v2                 |
| DB: db.kaiimhojwfgefbkiwzkm...     |       | DB: db.[STAGING_PROJECT_REF]...    |
| Bucket: database-backups (Private) |       | Bucket: database-backups (Private) |
+------------------------------------+       +------------------------------------+
```

### Safety Rules:
1. **Never use Production Database URL in Staging**: The backend has an automated guard in `backend/src/config/envValidation.js`. If `NODE_ENV=staging` and `DATABASE_URL` host contains `kaiimhojwfgefbkiwzkm.supabase.co`, the server immediately throws a fatal exception and halts.
2. **Never commit Staging or Production credentials**: All credentials must be configured strictly in Render dashboard environment settings.
3. **Always restore from verified backup**: Clone data from production nightly backup JSON using `backend/scripts/restoreDatabase.js`.

---

## 2. Step 1: Create a Separate Supabase Staging Project

1. Log into your [Supabase Dashboard](https://supabase.com/dashboard).
2. Click **New Project**:
   - **Name**: `messmate-staging`
   - **Region**: Singapore (`ap-southeast-1`) — matches Render deployment region.
   - **Database Password**: Generate and securely store a strong 32-character password.
   - **Pricing Plan**: Free tier (or Pro if organization pool).
3. Once the database is provisioned (approx 90 seconds):
   - Go to **Project Settings** -> **Database**.
   - Note the connection string (URI) with mode `Transaction Pooler` (Port 6543) or Direct session (Port 5432).
   - Ensure SSL mode is enabled (`?sslmode=require`).
4. Go to **Storage**:
   - Create a private bucket: `database-backups` (Toggle **Public Bucket: OFF**).
   - Create a public bucket for photos/menu if needed: `uploads` (Toggle **Public Bucket: ON**).

---

## 3. Step 2: Restore Data into Staging Database

To populate staging with actual historical data for realistic testing:

1. Download the latest backup JSON from production Supabase Storage (`database-backups/nightly/backup-YYYY-MM-DD_HH-mm-ss.json`) or trigger a manual backup from admin dashboard (`POST /api/admin/backup/now`).
2. Run the restore utility pointing to the staging database:

```bash
# Set staging connection string
export DATABASE_URL="postgresql://postgres:[STAGING_PASSWORD]@db.[STAGING_PROJECT_REF].supabase.co:5432/postgres?sslmode=require"

# Execute safe restore utility
node backend/scripts/restoreDatabase.js path/to/backup.json
```

3. The script will:
   - Print the staging DB host and confirm it is NOT the production host.
   - Print table row counts before restore.
   - Upsert all records in strict foreign-key order.
   - Print table row counts after restore.

---

## 4. Step 3: Configure Staging Environment Variables

In your staging environment (Render Web Service or local test file), configure the following variables:

| Variable | Staging Value | Purpose |
| :--- | :--- | :--- |
| `NODE_ENV` | `staging` | Triggers staging mode & security checks |
| `PORT` | `5000` | Backend listening port |
| `DATABASE_URL` | `postgresql://postgres:...@db.[STAGING_REF].supabase.co:5432/postgres?sslmode=require` | Staging database pooler |
| `DIRECT_URL` | `postgresql://postgres:...@db.[STAGING_REF].supabase.co:5432/postgres?sslmode=require` | Direct connection for migrations |
| `JWT_SECRET` | `[GENERATE_UNIQUE_64_CHAR_HEX]` | Distinct from production secret |
| `JWT_EXPIRES_IN` | `7d` | Token expiry |
| `FRONTEND_URL` | `https://messmate-staging.vercel.app,http://localhost:5173` | CORS allowed origins |
| `SUPABASE_URL` | `https://[STAGING_REF].supabase.co` | Staging Supabase URL |
| `SUPABASE_SERVICE_ROLE_KEY` | `[STAGING_SERVICE_ROLE_KEY]` | Staging Storage access |
| `OWNER_PHONE` | `9XXXXXXXXX` | Staging test admin phone |
| `OWNER_UPI_ID` | `yourname@bank` | Staging test UPI ID |

---

## 5. Step 4: Deploy `upgrade-v2` as a Separate Render Service

1. Log into your [Render Dashboard](https://dashboard.render.com).
2. Click **New +** -> **Web Service**.
3. Select the `Baramati_MessWala` repository.
4. Set the following deployment parameters:
   - **Name**: `messmate-backend-staging`
   - **Branch**: `upgrade-v2`
   - **Root Directory**: `backend`
   - **Environment**: `Node`
   - **Region**: `Singapore`
   - **Build Command**: `npm install && npx prisma generate`
   - **Start Command**: `node src/server.js`
   - **Health Check Path**: `/api/health`
   - **Plan**: Free or Starter
5. Under **Environment Variables**, add the staging variables from Step 4 above.
6. Click **Create Web Service**.

---

## 6. Step 5: Verification & Testing on Staging

Once deployed:

1. **Health Check**:
   ```bash
   curl -i https://messmate-backend-staging.onrender.com/api/health
   # Expected: HTTP 200 {"status":"healthy","database":"connected",...}
   ```
2. **Run Staging Migration**:
   ```bash
   # Run against staging DB
   npx prisma migrate deploy
   ```
3. **Verify Security Isolation**:
   - Attempt login with test customer credentials.
   - Verify that Customer A receives HTTP 403 when trying to access Customer B data.
   - Verify that owner login works and redirects to Admin Dashboard.
