# MessMate – Security Audit Report

**Project:** Baramati MessWala – MessMate  
**Branch:** `upgrade-v2`  
**Audit Scope:** Authentication, RBAC Isolation, JWT Lifecycle, QR Token Protection, File Downloads, CORS, Rate Limiting, Uploads, Environment Handling

---

## 1. Security Findings & Remediations

| # | Vulnerability / Risk | Severity | Location | Remediation Implemented | Verification Result |
|---|---|---|---|---|---|
| 1 | **IDOR on Notification Mark-as-Read:** `PUT /api/notifications/:id/read` updated any notification UUID without verifying `customerId === req.user.customer.id` | High | `backend/src/controllers/notification.controller.js` | Added ownership verification blocking `CUSTOMER` role with `403` when target notification belongs to another customer | **PASS** (code & route verified) |
| 2 | **JWT Exposed in Download Query Strings (`?token=`):** Invoice PDF & Excel export buttons leaked raw Bearer JWTs in browser history/referer/proxy logs via `<a href="...?token=">` | Medium | `AttendancePage.jsx`, `ReportsPage.jsx`, `BillingInvoicesPage.jsx`, `CustomerDetailsPage.jsx`, `CustomerBillsPage.jsx`, `frontend/src/services/api.js` | Added `downloadProtectedFile()` sending standard `Authorization: Bearer <token>` header and downloading via memory Blob URL | **PASS** (`GET /api/invoices/:id/pdf` verified with Bearer header returning PDF) |
| 3 | **Hardcoded Fallback `JWT_SECRET` Risk in Production:** `tokens.js` silently fell back to a repo literal string even if `NODE_ENV=production` lacked `JWT_SECRET` | High | `backend/src/utils/tokens.js` | Throws fatal startup error if `NODE_ENV === 'production'` and `process.env.JWT_SECRET` is missing | **PASS** (verified in `tokens.js`) |
| 4 | **Stale Cached QR Token Persisting After Logout:** `messmate_cached_customer_qr` in `localStorage` remained on device after logout | Medium | `frontend/src/context/AuthContext.jsx` | Cleared `messmate_cached_customer_qr` inside `logout()` | **PASS** (verified in `AuthContext.jsx`) |
| 5 | **Staff Directory Search Isolation:** Mounting Staff portal needed customer lookup without opening full Admin customer PII/CRUD routes | Medium | `backend/src/routes/staff.routes.js`, `backend/src/controllers/staff.controller.js`, `StaffCustomerSearchPage.jsx` | Added `GET /api/staff/customers-search` returning strictly directory verification fields (`id`, `name`, `customerCode`, `phone`, `status`, active plan) while keeping `/api/customers` POST/PUT/DELETE/reset-pin Admin-only (`403` for Staff) | **PASS** (E2E verified) |
| 6 | **Staff Login Rejection vs Route Protection Gap:** `STAFF` accounts existed cleanly in Staff schema & views while `App.jsx` redirected `/staff/*` -> `/login` | Medium | `App.jsx`, `backend/src/app.js`, `auth.controller.js` | Enabled active `STAFF` login (blocking deactivated `staff.isActive === false`), mounted `/api/staff` & `/staff/*` with `ProtectedRoute allowedRoles={['STAFF', 'ADMIN', 'SUPER_ADMIN']}`, verified Customer->Staff (`403`) & Staff->Admin (`403`) boundaries | **PASS** (`rbacEnforced: true` in E2E) |
| 7 | **Customer Attendance Endpoint Scope (`403`):** `GET /api/attendance` blocked `CUSTOMER` at route middleware despite controller scoping | Medium | `backend/src/routes/attendance.routes.js`, `attendance.controller.js` | Permitted `CUSTOMER` on `GET /api/attendance` with strict server-side `where.customerId = req.user.customer.id` override (client `customerId` query param ignored) | **PASS** (`s9_customerViewsAttendance: true`) |
| 8 | **Transient Rate-Limit / Cold-Start Logout Bug:** `AuthContext.checkAuth` logged out users on any network error (`429`, `503`) | Medium | `frontend/src/context/AuthContext.jsx` | Restricted auto-logout strictly to `err?.status === 401` | **PASS** |

---

## 2. Verified Existing Security Controls
- **No Frontend Service-Role Keys:** Confirmed zero `SUPABASE_SERVICE_ROLE_KEY` references in `frontend/` (`vite.config` only exposes `VITE_*` public vars).
- **Password Hashing:** `bcryptjs` (`saltRounds >= 10`) enforced across registration, admin creation, staff creation, and password resets; plaintext PIN column absent.
- **File Uploads:** `backend/src/middleware/upload.js` restricts MIME types to `image/jpeg`, `image/png`, `image/webp`, `image/jpg` with `5 MB` max size limit.
- **CORS Allowlist:** `backend/src/app.js` enforces configured `FRONTEND_URL`, official production domains, Vercel previews, and localhost origins with `helmet()` headers.
- **QR Validation:** `processAttendanceRecord` enforces active/approved customer status, active subscription validity dates, duplicate meal scan blocking (`unique_customer_meal_date`), and instant Admin revocation via `regenerateQrToken`. *(Recommendation: consider adding periodic auto-rotation or signed short-lived customer QR challenges if offline QR forwarding becomes a concern.)*
- **Production DB Untouched:** Staging database (`127.0.0.1:5433`) isolated via `startStagingServer`/`run_staging_backend.mjs` safety gate; zero production Supabase mutations performed.
