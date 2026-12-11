# MessMate – Security Audit (`Baramati Messwala`)

**Branch:** `upgrade-v2`  
**Status:** Verified locally & against `messmate_staging`.

---

## 1. Authentication, Passwords & Sessions
- **Password Hashing:** `bcryptjs` (salt rounds `10`–`12`); plaintext passwords and `$2a$`/`$2b$` hashes are never returned in API responses or written to logs.
- **JWT Security:** Enforced ≥32-char `JWT_SECRET` in `production`/`staging` (`envValidation.js`); header-only `Authorization: Bearer <token>` on mutations (`POST /api/payments?token=...` rejected with `401`).
- **Rate Limiting:** `express-rate-limit` protects login and password reset endpoints.

## 2. Authorization & Customer Isolation
- **Payment-Before-Approval Gate:** `verifyCustomerStatus` (`backend/src/controllers/customer.controller.js`) rejects customer approval (`400`) unless an admin-verified payment exists.
- **QR Attendance Integrity:** Duplicate scans in the same meal session and expired/inactive subscriptions are blocked server-side using IST calendar dates.
- **Role Boundaries:** Customers cannot access admin/staff routes or other customers' records (`403`); staff cannot access financial reports or private payment screenshots (`403`).

## 3. File Storage & Network Security
- **Private Uploads & Path Traversal:** `/uploads/screenshot-*` and `/uploads/payment-*` direct static serving is blocked (`404`); signed URL access (`/api/storage/secure-url`) validates customer ownership/admin role, blocks `database-backups` bucket (`403`), and rejects `../` traversal (`400`).
- **Magic-Byte Upload Validation:** Validates JPEG/PNG/WebP headers server-side.
- **CORS Allowlist:** Explicit `FRONTEND_URL` / `CORS_ALLOWED_ORIGINS` allowlist; `ALLOW_VERCEL_PREVIEWS="false"` prevents arbitrary preview-domain access.
- **Repository Hygiene:** `.env*`, service account JSONs, `.staging_pgdata/`, `backups/`, and signing keystores are excluded via `.gitignore` (verified `0` tracked secrets in `git ls-files`).

## 4. Android APK Security Requirements
- **Zero Secrets in Bundle:** Never include `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `FIREBASE_PRIVATE_KEY`, or keystore passwords in `frontend/` or `android/`.
- **APK Access Scope:** Customer-focused mobile flows authenticate via existing Express JWT over HTTPS; admin-only endpoints remain server-enforced (`403` for customer tokens).
- **Cleartext Traffic:** Disabled in production (`usesCleartextTraffic="false"` — HTTPS only).
