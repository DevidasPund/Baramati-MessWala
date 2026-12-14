# MessMate – Production Deployment Guide

**Business:** Baramati Messwala (बारामती मेसवाला)  
**Branch:** `upgrade-v2`  
**Backend Hosting:** Render (`render.yaml`, `messmate-backend`, `rootDir: backend`)  
**Frontend Hosting:** Vercel (`vercel.json`, `outputDirectory: frontend/dist`)  
**Firebase Services:** Authentication, Cloud Firestore, Storage, Cloud Functions v2 (`functions/`)  
**Authoritative Source DB (during cutover):** Supabase PostgreSQL 17 (`kaiimhojwfgefbkiwzkm`)

> **Approval Gate:** Do **not** deploy to Render, Vercel, or Firebase, modify DNS, or run production migration without explicit owner approval.

---

## 1. Backend Deployment — Render (`render.yaml`)
- **Service Name:** `messmate-backend` (`env: node`, `region: singapore`, `plan: starter`)
- **Root Directory:** `backend`
- **Build Command:** `npm install && npx prisma generate`
- **Start Command:** `node src/server.js`
- **Health Check Path:** `/api/health`
- **Auto-Deploy:** `false` (manual/approved deploys only)
- **Required Env Vars:** See [ENVIRONMENT_SETUP.md](ENVIRONMENT_SETUP.md) (`NODE_ENV=production`, `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `FRONTEND_URL`, `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_KEY` or `FIREBASE_CLIENT_EMAIL`/`FIREBASE_PRIVATE_KEY`, `OWNER_PHONE`, `WHATSAPP_ENABLED=false`).

---

## 2. Frontend Deployment — Vercel (`vercel.json`)
- **Build Command:** `cd frontend && npm install && npm run build`
- **Output Directory:** `frontend/dist`
- **SPA Routing:** Rewrite `/(.*)` -> `/index.html`
- **Headers:** `Cache-Control: public, max-age=31536000, immutable` on `/assets/*`; `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`.
- **Required Env Vars:** `VITE_API_URL=https://api.baramatimesswala.com/api` (or Render HTTPS URL) + `VITE_FIREBASE_*` web config for `baramati-messwala` (never backend secrets).

---

## 3. Firebase Deployment (`firebase.json`, `.firebaserc`)
- **Staging Alias:** `messmate-staging`
- **Production Project:** `baramati-messwala` (`303461128503`)
- **Cloud Functions (`functions/`):**
  - `api` (`onRequest`, `asia-south1`, `maxInstances: 10`, `512MiB`, strict Express CORS allowlist)
  - `scheduledExpiryReminders` (`0 8 * * *` `Asia/Kolkata`)
  - `scheduledAutoExpire` (`5 0 * * *` `Asia/Kolkata`)
  - `scheduledNightlyBackup` (`0 2 * * *` `Asia/Kolkata`)
  - Note: `ENABLE_CRON_JOBS='false'` is set in `functions/index.js` so in-process `node-cron` never duplicates Cloud Scheduler triggers.
- **Rules & Indexes:** `firestore.rules`, `firestore.indexes.json`, `storage.rules` (verify in emulator before any deploy).

---

## 4. Custom Domain & DNS Setup (Requires Owner Approval)
Expected domain mapping:
- **Frontend (`baramatimesswala.com`, `www.baramatimesswala.com`):**
  - Apex `A` record `@` -> Vercel Anycast IP (`76.76.21.21`, verify exact target in Vercel Domains dashboard)
  - `CNAME` record `www` -> `cname.vercel-dns.com`
- **Backend (`api.baramatimesswala.com`):**
  - `CNAME` record `api` -> `<messmate-backend>.onrender.com` (verify exact target in Render Custom Domains)
- **SSL & CORS:** Wait for automatic TLS/SSL provisioning on Vercel and Render, then set `FRONTEND_URL=https://baramatimesswala.com,https://www.baramatimesswala.com` in Render and `VITE_API_URL=https://api.baramatimesswala.com/api` in Vercel.

---

## 5. Rollback & Post-Deploy Verification
1. Verify `GET /api/health` returns HTTP `200` without exposing secrets.
2. Verify `GET /api/subscriptions/plans` returns exactly two canonical active plans (`₹1,800` and `₹3,500`).
3. Verify Admin, Staff, and Customer login + QR attendance + payment approval.
4. Rollback: keep `autoDeploy: false`, revert to previous Render/Vercel deployment, or switch `DB_DRIVER=postgres` if rolling back Firestore cutover.
