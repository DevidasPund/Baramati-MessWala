# MessMate – Keep-Alive & Cold-Start Mitigation Guide

**Last Verified:** 2027-01-02  
**Production Frontend (Firebase Hosting):** `https://baramati-messwala.web.app`  
**Production Backend (Render):** `https://baramati-messwala.onrender.com`  
**Database:** Supabase PostgreSQL

---

## 1. Current Architecture & Configuration Status

| Component | Verified in Repository (`render.yaml` / codebase) | Must Confirm in Dashboard |
|---|---|---|
| Frontend Host | Firebase Hosting (`https://baramati-messwala.web.app`, project `baramati-messwala`) | Confirm active `VITE_API_URL` points to `https://baramati-messwala.onrender.com` |
| Backend Host | Render Web Service `messmate-backend`, `plan: free`, `region: singapore` | Confirm live Render Dashboard plan, current monthly instance hours used, and `healthCheckPath` |
| Database | Supabase PostgreSQL (`DATABASE_URL` / `DIRECT_URL`) | Confirm Supabase project tier (Free projects pause after 7 days of inactivity) |

**Why Cold Starts Happen on Render Free:**  
Render Free web services automatically spin down after **15 minutes** of receiving no inbound HTTP traffic. The next incoming request triggers a wake-up/cold start (often ~45–60+ seconds).

---

## 2. Option A – Free Uptime Monitoring (UptimeRobot / cron-job.org)

You can reduce how often the Render Free backend sleeps by configuring an external HTTP monitor to ping the lightweight health endpoint every **5 minutes**.

### Target URL (Required)
- **URL:** `https://baramati-messwala.onrender.com/health`
- **Method:** `GET` (or `HEAD` if supported, `GET` recommended)
- **Expected Status:** `HTTP 200` (`{"status":"healthy","application":"MessMate"}`)
- **Interval:** Every **5 minutes**

> **Important Security & Performance Rules:**
> - Always target `/health` — it returns immediately without querying PostgreSQL or initializing heavy dependencies.
> - **Never** target `/health/db`, `/api/health`, login endpoints, or authenticated routes as a keep-alive ping.
> - **Never** put passwords, API keys, tokens, or secrets into any monitoring URL or query string.

### Setup Steps – UptimeRobot (Free Plan)
1. Sign in at [uptimerobot.com](https://uptimerobot.com/) and click **+ Add New Monitor**.
2. Set **Monitor Type** to **HTTP(s)**.
3. Set **Friendly Name** to `MessMate Backend Health`.
4. Set **URL** to `https://baramati-messwala.onrender.com/health`.
5. Keep **Monitoring Interval** at **5 minutes** (fixed interval on the Free plan).
6. Save the monitor and confirm the status turns **Up (HTTP 200)**.

### Setup Steps – cron-job.org (Free)
1. Sign in at [cron-job.org](https://cron-job.org/) and click **Create Cronjob**.
2. Set **Title** to `MessMate Keep-Alive`.
3. Set **URL** to `https://baramati-messwala.onrender.com/health`.
4. Set **Execution schedule** to **Every 5 minutes**.
5. Save and check **Execution history** to confirm `HTTP 200`.

### Free-Tier Limits & Caveats (Read Carefully)
- **Render Free Monthly Allowance:** Render provides **750 free instance hours per workspace per calendar month**. One service running 24/7 uses ~720–744 hours/month. If you run **more than one** free service in the same workspace, keeping services awake with 5-minute pings will exhaust the shared 750-hour quota before month-end and suspend all free services until the next month.
- **Not Guaranteed Permanent Uptime:** External pinging may reduce idle spin-downs during active hours, but **does not guarantee 100% uninterrupted availability**. Render can still restart/recycle instances, enforce `429` hibernate rate-limiting, or pause services if workspace hours are exceeded.
- **UptimeRobot Free Limits:** Up to **50 monitors**, **5-minute** minimum check interval.
- **cron-job.org Limits:** **30-second** request timeout (a 50–60s Render cold start can time out the first ping), and jobs are **automatically disabled after 15 consecutive failures** (plus fair-usage limits).

---

## 3. Option B – Render Starter Plan (Paid Always-On)

Upgrading `messmate-backend` from **Free** to **Starter** removes inactivity spin-downs completely.

### Key Differences vs Free
- **No Inactivity Sleep:** Paid instances stay running 24/7 and do not spin down after 15 minutes of inactivity.
- **Faster Login & Dashboards:** Customers and admins avoid 45–60s cold-start waits on first login of the morning/evening.
- **Higher Compute Baseline:** Starter provides **0.5 CPU / 512 MB RAM** (vs ~0.1 CPU on Free).
- **Pricing (Subject to Change):** Starts at **$7/month** per web service instance (verify exact current pricing on the [official Render Pricing page](https://render.com/pricing) before upgrading).

### Manual Upgrade Steps (User Action Only)
1. Open your [Render Dashboard](https://dashboard.render.com/) -> select **`messmate-backend`**.
2. Go to **Settings** (or **Instance Type**) -> click **Change Plan** -> select **Starter**.
3. Confirm billing details in Render (do not enable billing unless approved).
4. After the instance restarts, verify `GET https://baramati-messwala.onrender.com/health` and `GET https://baramati-messwala.onrender.com/health/db` return `HTTP 200` within ~1 second.

---

## 4. Practical Recommendation

- **Initial Testing / Low-Traffic Trials:** Use **Option A (UptimeRobot or cron-job.org every 5 minutes)** on `/health`, provided `messmate-backend` is the only free web service in your Render workspace. Expect occasional cold starts or timeouts and rely on the app's built-in 90-second wake-up flow.
- **Paying Client / Daily Mess Operations:** Upgrade to **Option B (Render Starter, $7/mo)** so breakfast/lunch/dinner QR attendance and customer logins never stall on a 60-second cold start. Free uptime monitoring is **not** a substitute for production-grade always-on hosting.

---

## 5. Troubleshooting `/health` vs `/health/db`

| Endpoint | Purpose | HTTP 200 | HTTP 503 | Timeout / No Response |
|---|---|---|---|---|
| `GET /health` | Lightweight app process check (no DB) | Backend Node process is awake and serving HTTP | Unexpected app error | Render service is asleep/booting or network/DNS issue |
| `GET /health/db` | Live PostgreSQL connectivity + latency check | Backend + Supabase PostgreSQL connected (`latencyMs` shown) | Backend is awake, **but Supabase PostgreSQL is unreachable/paused** | Backend is asleep/booting or DB connection hung |

**Avoiding Frontend vs Backend Confusion:**
- If `https://baramati-messwala.web.app` loads immediately, Firebase Hosting is fine.
- If login shows *"Server is starting..."*, test `https://baramati-messwala.onrender.com/health` directly in a browser tab:
  - If `/health` returns `200` quickly while `/health/db` returns `503`, check your **Supabase Dashboard** (the free DB may be paused after 7 days of inactivity, or `DATABASE_URL` may need verification).
  - If `/health` itself takes 45–60s and then returns `200`, it was a normal Render Free cold start.

---

## 6. Official Sources (Checked 2027-01-02)

- Render Free Tier & Spin-Down Docs: https://render.com/docs/free
- Render Pricing: https://render.com/pricing
- UptimeRobot Pricing / Free Plan: https://uptimerobot.com/pricing/
- cron-job.org Documentation / FAQ: https://cron-job.org/en/documentation/
