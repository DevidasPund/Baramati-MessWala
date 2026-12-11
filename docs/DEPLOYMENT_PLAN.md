# MessMate – Deployment Plan (`Baramati Messwala`)

**Release Branch:** `upgrade-v2`  
**Database:** Existing Supabase PostgreSQL (`kaiimhojwfgefbkiwzkm`) — **NO Firestore replacement, NO database reset.**

---

## 1. Website Hosting (Firebase Hosting – Spark Free Plan)
- **Source:** `frontend/dist` (built via `cd frontend && npm run build`).
- **Environment Variable:** `VITE_API_URL=https://api.baramatimesswala.com/api` (or `https://<render-service>.onrender.com/api` prior to custom domain DNS cutover).
- **SPA Routing:** `firebase.json` rewrites `** -> /index.html` for React Router refresh fallback.
- **Important Spark Plan Note:** Keep `firebase.json` Hosting rewrites **without** Cloud Functions (`"function": "api"`) when deploying on the free Spark plan with Express hosted on Render, because Cloud Functions v2 requires the Blaze plan.
- **Quotas (Spark):** 10 GB storage, 360 MB/day (~10 GB/month) transfer, automatic SSL/HTTPS.

---

## 2. Backend Hosting (Render)
- **Blueprint:** `render.yaml` (`rootDir: backend`, `buildCommand: npm install && npx prisma generate`, `startCommand: node src/server.js`, `healthCheckPath: /api/health`, `autoDeploy: false`).
- **Required Env Vars:** `NODE_ENV=production`, `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET` (≥32 chars), `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS` (including `https://baramatimesswala.com` and Capacitor origin if applicable), `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `WHATSAPP_ENABLED=false`, `ALLOW_VERCEL_PREVIEWS=false`.
- **Render Free vs Paid Warning:** Render Free instances sleep after 15 minutes of inactivity (causing 45–60s cold starts on first QR scan or login) and use ephemeral local disk (handled by uploading nightly backups to Supabase Storage `database-backups`). For uninterrupted daily mess operations, an always-on starter instance (`$7/month`) is recommended.

---

## 3. Custom Domain & DNS Checklist (Pending Owner Purchase & Approval)
- **Candidates Evaluated:** `baramatimesswala.com`, `baramatimesswala.in`, `messmate.in`, `messmateapp.in`.
- **Target Mapping:**
  - `baramatimesswala.com` -> Firebase Hosting (`A` / `TXT` verification records provided by Firebase Hosting Console).
  - `api.baramatimesswala.com` -> Render Custom Domain (`CNAME` pointing to `<service>.onrender.com`).
- **Ownership:** Domain must be registered under the client's own registrar account with WHOIS privacy enabled.

---

## 4. Deployment Execution Order (Wait for Approval at Each Step)
1. Confirm fresh pre-deploy Supabase backup in `database-backups`.
2. Deploy Render backend (`manual deploy` from `upgrade-v2`) and verify `GET /api/health` (`200`).
3. Build frontend with production `VITE_API_URL` and deploy to Firebase Hosting (`firebase deploy --only hosting`).
4. Verify live HTTPS endpoints, CORS headers, login, registration, and QR attendance.
5. Configure DNS & SSL only after domain ownership verification.
