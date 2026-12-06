# API_COMPATIBILITY_MATRIX.md

All Express routes in `backend/src/app.js` retain identical URLs, HTTP methods, JWT auth, and JSON response shapes (`{ success, message, data }`):

| Route Prefix | Controller | Key Endpoints | Firestore Adapter Parity |
|---|---|---|---|
| `/api/auth` | `auth.controller.js` | `POST /login`, `POST /register-customer`, `GET /me`, `POST /change-password` | Lookup `users` by `email`/`phone`, transactional user+customer+subscription create |
| `/api/admin` | `admin.controller.js` | `GET /dashboard-stats`, `GET /ration-planner`, `POST /customers/:id/reset-pin` | Aggregations over `customers`, `attendance`, `subscriptions`, `invoices`, `payments` |
| `/api/customers` | `customer.controller.js` | `GET /`, `GET /:id`, `PUT /:id/verify-status`, `GET /dashboard`, `POST /skip`, `POST /extra` | Paginated `customers` query, calendar aggregation, `mealBookings` writes |
| `/api/subscriptions` | `subscription.controller.js` | `GET /plans`, `POST /plans`, `PUT /plans/:id`, `GET /`, `POST /`, `PUT /:id/renew` | Active plan filtering (`isActive == true`), transactional subscription updates |
| `/api/attendance` | `attendance.controller.js` | `GET /`, `POST /scan`, `POST /manual`, `DELETE /:id`, `GET /export/excel` | Deterministic doc ID `${customerId}_${date}_${mealType}` prevents duplicates |
| `/api/menu` | `menu.controller.js` | `GET /today`, `GET /`, `POST /` | `foodMenu` deterministic doc ID `${date}_${mealType}` |
| `/api/extra-meals` | `extraMeal.controller.js` | `GET /`, `POST /book`, `GET /requests`, `POST /requests`, `PUT /requests/:id` | Mapped to `mealBookings` collection (`EXTRA_MEAL` / `MEAL_REQUEST`) |
| `/api/billing` & `/api/invoices` | `billing.controller.js` | `GET /`, `POST /generate`, `GET /:id/pdf` | `invoices` + `invoiceItems` batch queries + PDFKit generation preserved |
| `/api/payments` | `payment.controller.js` | `GET /stats`, `GET /`, `POST /`, `PUT /:id/verify`, `POST /manual-record`, `GET /:id/receipt/pdf` | Atomic transaction on `payments`, `invoices`, and `customers.advanceBalance` |
| `/api/dabba` | `dabba.controller.js` | `GET /daily`, `POST /batch-prepare`, `POST /mark-returned`, `PUT /:id/correction` | Preserved via Firestore adapter / `dailyDabba` collection |
| `/api/notifications`, `/api/feedback`, `/api/reports`, `/api/settings`, `/api/staff` | Respective controllers | Full CRUD, analytics, Excel export, settings | 1:1 collection parity with `notifications`, `feedback`, `complaints`, `businessSettings`, `staff` |
