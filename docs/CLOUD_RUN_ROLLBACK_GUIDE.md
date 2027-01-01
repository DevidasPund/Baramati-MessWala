# MessMate — Cloud Run Rollback Guide

If any issue occurs after cutting over to Google Cloud Run, you can roll back cleanly in under 2 minutes without touching Supabase database data.

---

## Option A: Roll Back Frontend Traffic to Render Backend

The existing Render backend (`https://baramati-messwala.onrender.com`) remains untouched and ready as a fallback.

**PowerShell:**
```powershell
cd frontend
$env:VITE_API_URL = "https://baramati-messwala.onrender.com"
npm run build
cd ..
firebase deploy --only hosting --project baramati-messwala
```

---

## Option B: Roll Back to Previous Cloud Run Revision

1. List recent revisions:
   ```powershell
   gcloud run revisions list --service=messmate-backend --region=asia-south1 --project=YOUR_GCP_PROJECT_ID
   ```
2. Route 100% of traffic back to a known-good revision:
   ```powershell
   gcloud run services update-traffic messmate-backend --to-revisions=PREVIOUS_REVISION_NAME=100 --region=asia-south1 --project=YOUR_GCP_PROJECT_ID
   ```

---

## Option C: Re-Enable In-Process Cron (If Pausing Cloud Scheduler)

- Pause the 3 Cloud Scheduler jobs in GCP Console (`Cloud Scheduler -> Pause`).
- Keep Render's `ENABLE_CRON_JOBS` enabled (default when not set to `false`).
