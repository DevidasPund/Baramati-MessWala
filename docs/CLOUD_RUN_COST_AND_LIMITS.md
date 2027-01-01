# MessMate — Google Cloud Run Cost, Quotas & Database Sleep Policy

## 1. Google Cloud Run Pricing Model (vs Render Free)

| Feature | Render Free (Current) | Cloud Run (`min-instances=0`) | Cloud Run (`min-instances=1`) |
|---|---|---|---|
| **Idle Sleep** | Hibernates after ~15 min inactivity; slow cold starts + HTTP 429 rate-limit during wakeups | Scales to zero when idle; Node.js container cold start ~1–3s | **Always warm** (0 cold starts) |
| **Free Tier** | Free with hibernation & monthly hour limits | Always Free tier: 2M requests/mo, 360k GB-sec memory, 180k vCPU-sec, 1 GB North America egress/mo (check GCP pricing for `asia-south1`) | Always-on instance consumes CPU/RAM even when idle (exceeds Always Free idle CPU allocation; billing required) |
| **Request Timeout** | ~100s | Up to 3600s (default 300s) | Up to 3600s |
| **Recommended Setting** | Rollback fallback | **Recommended default** for low-cost launch (`--min-instances=0`) | Use only if zero cold-start latency is required and billing budget allows |

> **Important:** Verify current Google Cloud Run `asia-south1` pricing and Always Free tier eligibility in the GCP Pricing Calculator before enabling `min-instances=1`.

---

## 2. Companion GCP Services

- **Artifact Registry:** Stores Docker images (`messmate-backend`). Periodically clean up old untagged/unused image digests to stay within the 0.5 GB free storage tier.
- **Secret Manager:** Stores `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `SCHEDULER_SHARED_SECRET`. Very low cost (~$0.06 per active secret version/month beyond free tier limits of 6 active secret versions).
- **Cloud Scheduler:** Up to 3 jobs/month per billing account are included in the GCP Free Tier — exact match for MessMate's 3 scheduled jobs (`daily-reminders`, `auto-expire`, `nightly-backup`).
- **Cloud Build:** 120 build-minutes/day free tier for `gcloud builds submit`.

---

## 3. Supabase PostgreSQL Sleep & Connection Policy

- **Supabase Free Tier:** Automatically pauses projects after **7 days of inactivity** (no database requests). Once paused, requests fail until restored from the Supabase Dashboard (takes ~1–2 minutes).
- **Important Fact:** Periodic HTTP `/api/health` pings are **not** an officially guaranteed way to keep a Supabase Free project active indefinitely; Supabase explicitly requires upgrading to **Supabase Pro** (paid compute) to guarantee zero inactivity pausing.
- **Connection Limits:** Use `DATABASE_URL` (Supabase Transaction/Session Pooler) for Cloud Run traffic and `DIRECT_URL` only for `npx prisma migrate deploy`.

---

## 4. SSE & Concurrency Limits on Cloud Run

- Set `--concurrency=80` (default) and `--timeout=300` (or `900` for longer SSE sessions).
- Because `realtimeHub.js` stores SSE clients in process memory (`clients = new Map()`), setting `--max-instances=1` ensures all connected Admin/Staff/Customer SSE clients share the same broadcast hub without requiring Redis.
- Frontend already includes automatic SSE reconnect and polling fallback if a container scales down or a 300s stream closes.
