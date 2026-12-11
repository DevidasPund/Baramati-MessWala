# MessMate – Domain Evaluation & Hosting Cost Control

## 1. Domain Candidates (Pending Client Registrar Check & Approval)
- **Primary Recommended:** `baramatimesswala.com` (`api.baramatimesswala.com` for backend API)
- **Alternatives:** `baramatimesswala.in`, `messmate.in`, `messmateapp.in`
- **Action Required:** Client must check live registrar availability, first-year/renewal pricing, and WHOIS privacy under **their own** domain registrar account (e.g., Cloudflare Registrar, Porkbun, Namecheap, GoDaddy) before any DNS records are configured.

## 2. Proposed DNS Records (Only After Domain Purchase & Approval)
| Subdomain / Host | Type | Target | Purpose |
| :--- | :--- | :--- | :--- |
| `@` (`baramatimesswala.com`) | `A` / `TXT` | Firebase Hosting IPs | Public React + Vite Web App |
| `www` | `CNAME` | Firebase Hosting target | Redirect/alias to root |
| `api` (`api.baramatimesswala.com`) | `CNAME` | `<render-service>.onrender.com` | Express Backend API |

## 3. Monthly Hosting Cost Comparison
| Component | Free Tier Option | Reliable Production Option | Notes |
| :--- | :--- | :--- | :--- |
| **Frontend (Firebase Hosting Spark)** | ₹0/month (10 GB storage, 360 MB/day) | Same (Spark free quota sufficient for mess traffic) | Automatic HTTPS |
| **Backend (Render Web Service)** | ₹0/month (Free) | ~$7/month (~₹600/month Starter) | **Free tier sleeps after 15m idle** (45–60s cold starts); Starter recommended for live QR attendance |
| **Database & Storage (Supabase)** | ₹0/month (Free: 500 MB DB, 1 GB Storage; pauses after 7d inactivity) | $25/month (~₹2,100/month Pro) | Free tier has no automated PITR; nightly JSON backups mitigate risk |
| **Push Notifications (FCM)** | ₹0/month | ₹0/month | Free unlimited FCM messages |
| **Domain (.com / .in)** | N/A | ~₹800–₹1,200/year | Client-owned registrar account |
