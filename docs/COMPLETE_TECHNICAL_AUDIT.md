# MessMate — Complete Technical Audit

**Project:** MessMate – Smart Mess & Tiffin Management System (`Baramati Messwala`)  
**Inspected Branch & HEAD:** `upgrade-v2` at `db1879f` (`security(firestore): enforce server-only financial writes and strict customer isolation`)  
**Parallel Hardening Branch (Unmerged):** `hardening/production-verification` at `c21121f`  

---

## 1. Architecture & Stack Inventory

| Layer | Technology | Entry Points & Modules |
| :--- | :--- | :--- |
| **Frontend** | React + Vite + Tailwind + Lucide + Recharts | `frontend/src/App.jsx`, `pages/public/*`, `pages/customer/*` (12 pages), `pages/admin/*` (19 pages), `pages/staff/*` (4 pages), `services/api.js` |
| **Backend API** | Node.js + Express (ESM) + Zod | `backend/src/server.js`, `backend/src/app.js`, 15 route modules (`routes/*.routes.js`), 16 controllers (`controllers/*.controller.js`), middleware (`auth.js`, `upload.js`, `auditLogger.js`, `errorHandler.js`) |
| **Database / ORM** | PostgreSQL / Supabase + Prisma 6 | `backend/prisma/schema.prisma`, `migrations/` (`0_init`, `20261125_upgrade_v2_advance_and_security`) |
| **Storage** | Supabase Storage (primary) + local fallback | `backend/src/integrations/storage.js` (buckets: `payment-screenshots`, `customer-profiles`, `database-backups`, `food-images`, `business-assets`) |
| **Integrations & Jobs** | Meta WhatsApp Cloud API, Email (`Resend`/`Brevo`), `node-cron`, `pdfkit`, `xlsx` | `integrations/whatsapp.js`, `jobs/cronJobs.js`, `utils/pdfInvoice.js`, `utils/excelExport.js`, `utils/backupService.js` |
| **Firebase Scaffolding** | Firebase Admin SDK + Cloud Functions v2 wrapper + Rules | `firebase.json`, `.firebaserc`, `firestore.rules`, `storage.rules`, `firestore.indexes.json`, `functions/index.js`, `backend/src/config/firebase.js`, `backend/src/repositories/firestoreAdapter.js` |

---

## 2. Feature-to-API-to-Database Mapping

- **Auth & Profile:** `/api/auth/*` (`login`, `register`, `register-customer`, `me`, `update-profile`, `change-password`, `forgot-password`, `reset-password`) → `User`, `Customer`, `Staff`, `PasswordResetToken`, `AuditLog`
- **Customer Operations:** `/api/customers/*` & `/api/customer/*` → `Customer`, `Subscription`, `Attendance`, `MealRequest`, `ExtraMeal`, `Invoice`, `Payment`, `Feedback`
- **Subscriptions & Plans:** `/api/subscriptions/*` → `SubscriptionPlan`, `Subscription`, `Invoice`, `InvoiceItem`, `Payment`
- **QR Attendance:** `/api/attendance/*` → `Attendance`, `MessQrSession`, `Subscription`, `MealRequest`
- **Billing & Payments:** `/api/invoices/*`, `/api/payments/*` → `Invoice`, `InvoiceItem`, `Payment`, `Customer` (`advanceBalance`)
- **Reports & Admin:** `/api/admin/*`, `/api/reports/*`, `/api/settings/*`, `/api/notifications/*` → `BusinessSettings`, `Notification`, `Complaint`, `FoodMenu`, `DailyDabba`

---

## 3. Disconnected / Outdated / Duplicate Implementations
1. **Unmerged Branches (`upgrade-v2` vs `hardening/production-verification`):** Fixes for `tokens.js`, `envValidation.js`, `verifyCustomerStatus` payment-before-approval, 12-report engine, WhatsApp `sendNotification` test-mode guard, and `SubscriptionPlansPage` canonical 2-plan enforcement currently live on `hardening/production-verification` (`c21121f`) and are **not yet merged** into `upgrade-v2` (`db1879f`).
2. **Broken `functions/index.js` Packaging:** Imports `../backend/src/app.js` outside the `functions/` source directory and sets `cors: true` on `onRequest`, bypassing Express's origin allowlist.
3. **Unsafe `passwordHash` Exposure in Migration Scripts:** Both `backend/migrate-supabase-to-firebase.js` (deletes `doc.password` instead of `doc.passwordHash`) and `backend/scripts/migratePostgresToFirestore.js` (explicitly copies `passwordHash: u.passwordHash`) write bcrypt hashes into Firestore `users` documents.
