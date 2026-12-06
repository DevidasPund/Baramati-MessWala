# MessMate — Production Deployment Checklist

**Backend Hosting:** Render (`render.yaml`, `rootDir: backend`)  
**Frontend Hosting:** Vercel (`frontend/vercel.json`)  
**Database & Storage:** Supabase PostgreSQL + Supabase Storage  

---

## 1. Pre-Deployment Environment Variables

### Render (Backend)
- `NODE_ENV=production`
- `PORT=5000`
- `DATABASE_URL` & `DIRECT_URL` (Supabase PostgreSQL with `sslmode=require`)
- `JWT_SECRET` (strong random >= 32 chars)
- `JWT_EXPIRES_IN=7d`
- `FRONTEND_URL=https://baramatimesswala.com,https://www.baramatimesswala.com`
- `CORS_ALLOWED_ORIGINS` (optional exact Vercel production/preview URL, no wildcards)
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (required for private bucket signed URLs & uploads)
- `SUPABASE_ANON_KEY`

### Vercel (Frontend)
- `VITE_API_URL=https://<your-render-backend-domain>/api`
- `VITE_APP_NAME=MessMate`
- `VITE_BUSINESS_NAME=Baramati Messwala`
- **Never** set `SUPABASE_SERVICE_ROLE_KEY` or `JWT_SECRET` in Vercel or any `VITE_*` variable.

---

## 2. Supabase Storage Verification
1. Verify buckets exist in Supabase Dashboard -> Storage:
   - `payment-screenshots` (**Private**)
   - `customer-profiles` (**Private**)
   - `database-backups` (**Private**)
   - `food-images` (**Public**)
   - `business-assets` (**Public**)
2. Confirm `payment-screenshots` and `database-backups` have **Public = false**.

---

## 3. Post-Deploy Smoke Checks
1. `GET https://<backend>/api/health` -> `200 OK` (`database.status: "connected"`).
2. `GET https://<backend>/api/storage/secure-url?bucket=payment-screenshots&path=test.jpg` without token -> `401`.
3. `GET https://<backend>/api/storage/secure-url?bucket=database-backups&path=test.json` with Admin token -> `403`.
4. Test CORS from `https://baramatimesswala.com` (allowed) and an unapproved `.vercel.app` origin (blocked).
5. Confirm demo accounts (`admin@baramatimesswala.com`, `staff@baramatimesswala.com`, `customer@baramatimesswala.com`) are disabled or have rotated production passwords.
