# MessMate — Google Cloud Run Deployment Guide

**Architecture:** `React + Vite (Firebase Hosting)` -> `Google Cloud Run (asia-south1)` -> `Supabase PostgreSQL + Supabase Storage`

---

## Step 1: Prerequisites & GCP Setup

1. Install **Google Cloud SDK (`gcloud`)** and authenticate:
   ```powershell
   gcloud auth login
   gcloud config set project YOUR_GCP_PROJECT_ID
   ```
2. Enable required GCP APIs:
   ```powershell
   gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com cloudscheduler.googleapis.com
   ```
3. Create an Artifact Registry repository in Mumbai (`asia-south1`):
   ```powershell
   gcloud artifacts repositories create messmate --repository-format=docker --location=asia-south1 --description="MessMate backend images"
   ```

---

## Step 2: Configure Secret Manager

Create each secret listed in [CLOUD_RUN_ENV_TEMPLATE.md](file:///c:/Users/devid/Downloads/Baramati_MessWala/docs/CLOUD_RUN_ENV_TEMPLATE.md) via Google Cloud Console or PowerShell (example):

```powershell
# Repeat for DATABASE_URL, DIRECT_URL, JWT_SECRET, SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, SCHEDULER_SHARED_SECRET
"YOUR_VALUE" | gcloud secrets create DATABASE_URL --data-file=-
```

Grant the Cloud Run runtime service account (`YOUR_PROJECT_NUMBER-compute@developer.gserviceaccount.com`) the **Secret Manager Secret Accessor** role (`roles/secretmanager.secretAccessor`).

---

## Step 3: Build & Push Backend Image

**PowerShell:**
```powershell
$PROJECT_ID = "YOUR_GCP_PROJECT_ID"
$IMAGE = "asia-south1-docker.pkg.dev/$PROJECT_ID/messmate/messmate-backend:latest"
gcloud builds submit ./backend --project=$PROJECT_ID --tag=$IMAGE
```

**Windows CMD:**
```cmd
set PROJECT_ID=YOUR_GCP_PROJECT_ID
set IMAGE=asia-south1-docker.pkg.dev/%PROJECT_ID%/messmate/messmate-backend:latest
gcloud builds submit ./backend --project=%PROJECT_ID% --tag=%IMAGE%
```

*(Bash users can also run `scripts/build-cloud-run.sh`.)*

---

## Step 4: Deploy to Cloud Run

**PowerShell (scale-to-zero default; use `--min-instances=1` only if always-warm is desired):**
```powershell
gcloud run deploy messmate-backend `
  --project=$PROJECT_ID `
  --region=asia-south1 `
  --image=$IMAGE `
  --platform=managed `
  --allow-unauthenticated `
  --port=8080 `
  --cpu=1 `
  --memory=512Mi `
  --min-instances=0 `
  --max-instances=1 `
  --concurrency=80 `
  --timeout=300 `
  --set-env-vars="NODE_ENV=production,FRONTEND_URL=https://baramati-messwala.web.app,CORS_ALLOWED_ORIGINS=https://baramati-messwala.web.app,https://baramati-messwala.firebaseapp.com,ENABLE_CRON_JOBS=false" `
  --set-secrets="DATABASE_URL=DATABASE_URL:latest,DIRECT_URL=DIRECT_URL:latest,JWT_SECRET=JWT_SECRET:latest,SUPABASE_URL=SUPABASE_URL:latest,SUPABASE_ANON_KEY=SUPABASE_ANON_KEY:latest,SUPABASE_SERVICE_ROLE_KEY=SUPABASE_SERVICE_ROLE_KEY:latest,SCHEDULER_SHARED_SECRET=SCHEDULER_SHARED_SECRET:latest"
```

---

## Step 5: Database Migration Verification (Non-Destructive)

Only run pending Prisma migrations using `DIRECT_URL` when schema changes exist:
```powershell
cd backend
npx prisma migrate status
# If pending migrations exist and are verified:
npx prisma migrate deploy
```
> Never run `prisma migrate reset` or `prisma db push` against production.

---

## Step 6: Configure Cloud Scheduler Jobs (Asia/Kolkata)

Replace `CLOUD_RUN_URL` and `YOUR_SCHEDULER_SHARED_SECRET` with your actual values:

```powershell
# 1. Daily Reminders (08:00 AM IST)
gcloud scheduler jobs create http messmate-daily-reminders --location=asia-south1 --schedule="0 8 * * *" --time-zone="Asia/Kolkata" --uri="CLOUD_RUN_URL/api/internal/jobs/daily-reminders" --http-method=POST --headers="x-scheduler-secret=YOUR_SCHEDULER_SHARED_SECRET"

# 2. Auto Expire Subscriptions (00:05 AM IST)
gcloud scheduler jobs create http messmate-auto-expire --location=asia-south1 --schedule="5 0 * * *" --time-zone="Asia/Kolkata" --uri="CLOUD_RUN_URL/api/internal/jobs/auto-expire" --http-method=POST --headers="x-scheduler-secret=YOUR_SCHEDULER_SHARED_SECRET"

# 3. Nightly Backup to Supabase Storage (02:00 AM IST)
gcloud scheduler jobs create http messmate-nightly-backup --location=asia-south1 --schedule="0 2 * * *" --time-zone="Asia/Kolkata" --uri="CLOUD_RUN_URL/api/internal/jobs/nightly-backup" --http-method=POST --headers="x-scheduler-secret=YOUR_SCHEDULER_SHARED_SECRET"
```

---

## Step 7: Point Firebase Hosting Frontend to Cloud Run

**PowerShell:**
```powershell
cd frontend
$env:VITE_API_URL = "https://YOUR-CLOUD-RUN-SERVICE-URL"
npm run build
cd ..
firebase deploy --only hosting --project baramati-messwala
```

---

## Step 8: Post-Deploy Smoke Checks

1. `GET https://YOUR-CLOUD-RUN-SERVICE-URL/health` -> HTTP `200`, `{"status":"healthy","application":"MessMate"}`.
2. `GET https://YOUR-CLOUD-RUN-SERVICE-URL/api/health` -> HTTP `200`, `database.status: "connected"`.
3. Open `https://baramati-messwala.web.app` and verify Admin & Customer login, CORS headers, and SSE stream connection.
