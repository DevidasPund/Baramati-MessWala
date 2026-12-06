# MessMate — Production Security Audit Report

**Project:** MessMate — Baramati Messwala  
**Branch:** `upgrade-v2`  
**Audit & Hardening Date:** 2026-12-06  

---

## Executive Summary

A full-stack security audit and hardening pass was executed across authentication, private file storage authorization, file upload handling, CORS, frontend API configuration, production seeding guards, Render deployment configuration, and Git repository hygiene.

---

## Findings & Remediations

| Area | Finding Before Hardening | Remediation Implemented | File(s) |
| :--- | :--- | :--- | :--- |
| **Private Storage Authorization** | `/api/storage/secure-url` only checked `authenticate`; any authenticated `CUSTOMER` or `STAFF` could request signed URLs for any bucket (including `database-backups`) or any customer's `payment-screenshots`. No path traversal check; 3600s expiry. | Added `getSecureStorageUrl` with explicit bucket allowlist (`payment-screenshots`, `customer-profiles`), strict `isSafeStoragePath()` traversal rejection, `STAFF` denial (403), `CUSTOMER` DB ownership check via `prisma.payment`, `ADMIN`/`SUPER_ADMIN` access, 404 for missing files, and 180s signed URL expiry. | `backend/src/controllers/storage.controller.js`, `backend/src/app.js` |
| **JWT Query-Param Auth (`?token=`)** | `authenticate` accepted `req.query.token` across every protected route, risking JWT leakage in logs, browser history, and Referer headers. | Removed `req.query.token` fallback; `authenticate` now strictly requires `Authorization: Bearer <token>`. Frontend already uses `downloadProtectedFile()` with Bearer headers. | `backend/src/middleware/auth.js`, `frontend/src/services/api.js` |
| **Upload Storage & Validation** | `multer.diskStorage` wrote files to local `uploads/` (ephemeral on Render) and served all `/uploads/*` publicly without auth. Only client MIME header was checked. | Switched to `multer.memoryStorage()`, added `validateImageMagicBytes()` (JPEG/PNG/WebP header check) + `crypto.randomUUID()` filenames, routed uploads to Supabase Storage (`payment-screenshots` private, `food-images` & `business-assets` public), blocked `/uploads/payment-screenshots`, `/uploads/customer-profiles`, `/uploads/database-backups` with 403, and disabled static `/uploads` in `NODE_ENV=production`. | `backend/src/middleware/upload.js`, `backend/src/integrations/storage.js`, `backend/src/controllers/payment.controller.js`, `backend/src/controllers/menu.controller.js`, `backend/src/controllers/settings.controller.js`, `backend/src/app.js` |
| **Wildcard CORS (`*.vercel.app`)** | `app.js` permitted any origin ending in `.vercel.app` with `credentials: true`. | Removed `.endsWith('.vercel.app')`. Replaced with explicit allowlist (`FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`, `https://baramatimesswala.com`, `https://www.baramatimesswala.com`, and `localhost` only when `NODE_ENV !== 'production'`). | `backend/src/app.js` |
| **Demo Seed Guard** | `seed.js` checked Supabase hostnames but did not block `NODE_ENV=production` on other database hosts. | Added explicit `if (process.env.NODE_ENV === 'production') process.exit(1)` guard before Prisma initialization, alongside existing Supabase host abort. Verified via `NODE_ENV=production node prisma/seed.js`. | `backend/prisma/seed.js` |
| **Frontend API URL** | `frontend/.env` uses `/api` for Vite local dev proxy; production requires explicit `VITE_API_URL`. | Added production warning in `api.js` if `VITE_API_URL` resolves to relative `/api` in `PROD`; verified `frontend/.env` is gitignored and `frontend/.env.example` documents Render/custom domain URLs. | `frontend/src/services/api.js`, `frontend/.env.example` |
| **Repository Hygiene** | Verified `git ls-files` contains no `.env`, service-account JSON, `.staging_pgdata`, or database backup dumps. | Confirmed `.gitignore` blocks `.env`, `backend/.env`, `frontend/.env`, `uploads/*`, `backups/`, `.staging_pgdata/`, and `*service-account*.json`. | `.gitignore` |

---

## Verification Results

- **Backend Test Suite:** `124/124` tests passing across `15` suites (including 12 new security tests in `backend/tests/securityHardening.test.js`) against staging PostgreSQL (`127.0.0.1:5433`).
- **Frontend Production Build:** `cd frontend; npm run build` succeeded cleanly (`vite build`).
- **Production Seed Guard:** `NODE_ENV=production node prisma/seed.js` exited with code `1` (`SAFETY ABORT`).
