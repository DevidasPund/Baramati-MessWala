# MessMate — Environment Setup & Secrets Reference

**Project:** MessMate – Smart Mess & Tiffin Management System (Baramati Messwala)  
**Important:** Never commit `.env`, `.env.staging`, service account JSON files, or `.jks` keystores. All secret values are omitted below.

---

## 1. Environment Separation Rules
Enforced at backend startup by `backend/src/config/envValidation.js`:
- **`staging`** (`NODE_ENV=staging` or `APP_ENV=staging`):
  - Refuses to start if `DATABASE_URL` points to production Supabase (`kaiimhojwfgefbkiwzkm.supabase.co`).
  - Refuses to start if `FIREBASE_PROJECT_ID` is production (`baramati-messwala` or `303461128503`).
  - Enforces `JWT_SECRET` length >= 32 characters without weak/default patterns.
- **`production`** (`NODE_ENV=production`):
  - Requires `FRONTEND_URL` and strong `JWT_SECRET` (>= 32 chars).
  - Refuses to start if `FIREBASE_PROJECT_ID` is `messmate-staging`, `demo-messmate-local`, or `messmate-local`.

---

## 2. Backend Environment Variables (`backend/.env` / Render)

| Variable | Local Dev | Staging (`messmate-staging`) | Production (`baramati-messwala`) |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | `development` | `staging` | `production` |
| `PORT` | `5000` | `5000` | `5000` (or Render `$PORT`) |
| `DATABASE_URL` | `postgresql://...@127.0.0.1:5433/messmate_staging` | Staging PostgreSQL URI | Supabase Production Pooler/Direct URI (for migration/rollback) |
| `DIRECT_URL` | Same as `DATABASE_URL` | Staging Direct URI | Supabase Direct URI (`db.kaiimhojwfgefbkiwzkm.supabase.co:5432`) |
| `FIREBASE_PROJECT_ID` | `messmate-local` | `messmate-staging` | `baramati-messwala` |
| `FIREBASE_SERVICE_ACCOUNT_KEY` | Optional (emulator uses `FIRESTORE_EMULATOR_HOST`) | Required for live staging tests | Required (backend-only JSON/base64; never in frontend) |
| `JWT_SECRET` | Local dev secret | >= 32 char random hex | >= 32 char random hex (Render `generateValue: true`) |
| `FRONTEND_URL` | `http://localhost:5173` | Staging URL | `https://baramatimesswala.com` |
| `OWNER_PHONE` | Test 10-digit mobile | Synthetic owner mobile | Production owner mobile |
| `SECONDARY_OWNER_PHONE` | Optional | Optional | Optional secondary owner mobile |
| `WHATSAPP_ENABLED` | `false` | `false` | `false` until Meta Cloud API approved |
| `WHATSAPP_ACCESS_TOKEN` / `PHONE_NUMBER_ID` / `BUSINESS_ACCOUNT_ID` / `WEBHOOK_VERIFY_TOKEN` | Empty | Empty | Set only when `WHATSAPP_ENABLED=true` |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | Optional | Optional | Required if Supabase Storage/backup upload is active |

---

## 3. Frontend Environment Variables (`frontend/.env` / Vercel)
**Security Rule:** Never place `FIREBASE_SERVICE_ACCOUNT_KEY`, `DATABASE_URL`, `JWT_SECRET`, or `SUPABASE_SERVICE_ROLE_KEY` in any `VITE_*` variable.

| Variable | Local Dev | Staging (`frontend/.env.staging`) | Production (Vercel) |
| :--- | :--- | :--- | :--- |
| `VITE_API_URL` | `/api` (Vite proxy) | Staging API URL | `https://api.baramatimesswala.com/api` (or Render HTTPS URL) |
| `VITE_FIREBASE_API_KEY` | Optional | Configured (`messmate-staging`) | `baramati-messwala` Web App API Key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Optional | Configured (`messmate-staging`) | `baramati-messwala.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Optional | `messmate-staging` | `baramati-messwala` |
| `VITE_FIREBASE_STORAGE_BUCKET` | Optional | Configured (`messmate-staging`) | `baramati-messwala.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Optional | Configured (`messmate-staging`) | `303461128503` |
| `VITE_FIREBASE_APP_ID` | Optional | Configured (`messmate-staging`) | `baramati-messwala` Web App ID |
| `VITE_FIREBASE_MEASUREMENT_ID` | Optional | Optional | Optional GA4 Measurement ID |

---

## 4. Missing-Credentials Status Report (Verified 2026-12-14)
- **Local Staging Firebase Admin SDK (`messmate-staging`):** **CONFIGURED & VERIFIED** via local `GOOGLE_APPLICATION_CREDENTIALS` JSON outside the repository (live `messmate-staging` Admin SDK, `listUsers`, BCRYPT `signInWithPassword`, and Custom Claims passed). *Ensure any previously exposed key is revoked in Google Cloud Console.*
- **Live Supabase Production DB (`kaiimhojwfgefbkiwzkm`):** `backend/.env` credentials fail authentication (`Authentication failed against database server`); `SUPABASE_SERVICE_ROLE_KEY` is empty.
- **Production Firebase Web App (`baramati-messwala`):** To be set in Vercel dashboard before production deploy.
