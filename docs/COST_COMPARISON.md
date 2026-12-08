# MessMate — Hosting & Storage Cost Comparison

> **Assumptions:** Small-to-medium local mess (~100–300 active customers, ~6,000–15,000 QR scans/month, ~300 payment screenshots/month @ ~500 KB each ≈ 150 MB/month). Free quotas change over time; verify current provider pricing before billing changes.

| Component | Current: Supabase + Render (+ Vercel) | Target: Firebase (Blaze Pay-As-You-Go) |
| :--- | :--- | :--- |
| **Database** | Supabase Free Tier (500 MB DB, 5 GB egress) or Pro (\$25/mo) | Firestore (Free daily quota: 50K reads, 20K writes, 20K deletes, 1 GiB storage; paid beyond free tier) |
| **Backend Compute** | Render Free (sleeps after 15m, ~45–60s cold start) or Starter (\$7/mo always-on) | Cloud Functions v2 (Blaze required; 2M invocations/mo free, CPU/memory billed beyond free quota) |
| **File Storage** | Supabase Storage (1 GB free, 5 GB egress) | Firebase Storage / GCS (Blaze required; 5 GB free in `us-*`, 1 GB/day egress) |
| **Frontend Hosting** | Vercel Hobby (Free for non-commercial; Pro \$20/mo commercial) | Firebase Hosting (10 GB storage, 360 MB/day transfer free) |
| **Estimated Monthly Total** | **\$0–\$7/mo** (Free Supabase + Render Starter) up to **\$25–\$32/mo** (Supabase Pro + Render Starter) | **\$0–\$5/mo** within free quotas on Blaze (card required; spikes possible without budget alerts & read caching) |

**Cost-Control Recommendations:** Keep public menu/plan reads cached, avoid unbounded Firestore `onSnapshot` listeners, paginate all admin tables (`limit <= 100`), and compress payment screenshots client-side (`<= 5 MB` max).
