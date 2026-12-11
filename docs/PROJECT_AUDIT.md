# MessMate – Project Audit (`Baramati Messwala`)

**Branch:** `upgrade-v2` (HEAD `8f69fec`)  
**Scope:** Full-stack inspection of `frontend/`, `backend/`, PostgreSQL/Supabase schema, security, tests, and deployment configs.

---

## 1. Verified Technology Stack

### Frontend (`frontend/package.json`)
- **Framework:** React `^18.x` + Vite `^5.4.14` (`@vitejs/plugin-react ^4.3.4`)
- **Routing & HTTP:** `react-router-dom ^6.29.0`, `axios`
- **Styling & Icons:** Tailwind CSS, `lucide-react`, `react-hot-toast`
- **QR & Charts:** `qrcode.react`, `html5-qrcode`, `recharts`
- **Firebase Client SDK:** `firebase ^13.5.0` (additive Auth/Firestore/Storage initialization in `frontend/src/config/firebase.js`)

### Backend (`backend/package.json`)
- **Runtime & Web Framework:** Node.js `>=20` (ESM `"type": "module"`), `express ^4.21.2`
- **ORM & Database:** `prisma ^6.4.0` + `@prisma/client ^6.4.0` -> PostgreSQL (`Supabase`, Project Ref `kaiimhojwfgefbkiwzkm`)
- **Authentication & Validation:** `jsonwebtoken ^9.0.2`, `bcryptjs ^3.0.2`, `zod ^4.6.7`
- **Security & Middleware:** `helmet ^8.0.0`, `cors ^2.8.5`, `express-rate-limit ^8.7.4`, `morgan ^1.10.0`, `multer ^1.4.5-lts.1`
- **Storage, Exports & Scheduling:** `@supabase/supabase-js ^2.119.0`, `pdfkit ^0.16.0`, `xlsx ^0.18.5`, `qrcode ^1.5.4`, `node-cron ^4.6.0`

---

## 2. Backend API Modules (`backend/src/routes/`)
15 route modules mounted under `/api`:
- `auth.routes.js` — Login (`mobile+password` for customers, `email/mobile+password` for admin/staff), mandatory 5-field student registration (`POST /api/auth/register-customer`), password recovery & initial password change.
- `admin.routes.js` — Dashboard KPIs (`/api/admin/dashboard-stats`), ration planner, pending customer approvals.
- `customer.routes.js` — Customer profile, dashboard (`/api/customer/dashboard`), verification/approval (`verifyCustomerStatus` enforcing admin-verified payment before activation).
- `subscription.routes.js` — Canonical two monthly plans (`M-LUNCH-ONLY` ₹1,800/month, `M-FULL-2MEAL` ₹3,500/month), assignment, renewal.
- `attendance.routes.js` — Mess QR session generation, customer/staff QR scanning, atomic duplicate-scan prevention, IST date validation.
- `menu.routes.js`, `extraMeal.routes.js`, `dabba.routes.js` — Daily/weekly menus, meal skips, extra meal bookings, tiffin tracking.
- `billing.routes.js`, `payment.routes.js` — Monthly invoices, integer-paise balance calculations, UPI/cash payment submissions, admin payment verification.
- `report.routes.js` — 12 business report types with CSV/Excel/PDF exports.
- `notification.routes.js`, `feedback.routes.js`, `settings.routes.js`, `staff.routes.js` — Notifications, feedback/complaints, business settings, staff management.

---

## 3. Database Models (`backend/prisma/schema.prisma`)
All 20 relational models preserved on PostgreSQL:
`User`, `Customer`, `Staff`, `SubscriptionPlan`, `Subscription`, `Attendance`, `FoodMenu`, `ExtraMeal`, `MealRequest`, `Invoice`, `InvoiceItem`, `Payment`, `Notification`, `Feedback`, `Complaint`, `BusinessSettings`, `AuditLog`, `PasswordResetToken`, `MessQrSession`, `DailyDabba`.

---

## 4. Readiness Summary
- **Backend + Database + Web Frontend:** **READY** (all 163 automated staging tests and production build pass).
- **Android Capacitor APK:** **PENDING / BLOCKED** (Capacitor configuration can be scaffolded locally, but Android SDK / `sdkmanager` / `gradle` / `adb` are not installed on this build machine, so APK compilation and physical-device testing cannot execute here).
