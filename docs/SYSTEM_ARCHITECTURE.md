# MessMate – System Architecture (`Baramati Messwala`)

## 1. Production Target Architecture (Existing Supabase + Render + Firebase Hosting Spark + Capacitor Android)

```text
  [ React + Vite Web SPA ]           [ Capacitor Android App ]
  (Firebase Hosting Spark)           (in.baramatimesswala.messmate)
             |                                   |
             +----------- HTTPS REST ------------+
                              |
                              v
                 [ Node.js + Express API ]
                 (Render: api.baramatimesswala.com)
                 - JWT Auth + bcryptjs
                 - Helmet, Rate Limiter, Strict CORS
                 - node-cron (Asia/Kolkata) + PG Advisory Locks
                              |
              +---------------+---------------+
              |                               |
              v                               v
  [ Supabase PostgreSQL ]           [ Supabase Storage ]
  (Prisma ORM, 20 Models)           (Private Screenshots, Invoices,
                                     Nightly JSON Backups, Public Assets)
```

---

## 2. Authentication & Role-Based Access Control (RBAC)
- **Roles:** `SUPER_ADMIN`, `ADMIN`, `STAFF`, `CUSTOMER`.
- **Token Issuance:** Backend issues HS256 JWT (`JWT_SECRET`, `JWT_EXPIRES_IN=7d`) attached via `Authorization: Bearer <token>`.
- **Customer Access Gate:** Newly registered students start in `PENDING_APPROVAL` with `Subscription.status = PENDING`. Dashboard access is blocked (`403 PENDING_APPROVAL`) until an admin verifies payment and approves the customer.
- **Role Isolation:**
  - `CUSTOMER` routes (`/api/customer/*`) strictly derive `customerId` from `req.user.customer.id` (client IDs ignored).
  - `STAFF` routes allow attendance/QR scanning and customer search, while blocking `/api/admin/*`, `/api/reports/*`, and private payment screenshots (`403`).
  - `ADMIN` / `SUPER_ADMIN` routes control approvals, payment verification, plans, billing, settings, and reports.

---

## 3. Financial & Timezone Architecture
- **Timezone:** All meal cutoffs, attendance windows, expiry checks, and daily report presets use `Asia/Kolkata` (`IST`, UTC+05:30).
- **Monetary Math:** Integer-paise calculations prevent floating-point drift; PostgreSQL stores `Decimal(10, 2)` for prices, invoices, payments, and advance balances.
- **Canonical Plans:** Strictly two active monthly plans (`1 Time Meal Plan` ₹1,800/30 days, `2 Time Meal Plan` ₹3,500/30 days) enforced by `ensureCanonicalTwoPlans()`.
