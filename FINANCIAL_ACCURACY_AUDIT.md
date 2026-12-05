# MessMate – Financial Accuracy & Security Audit

**Project:** Baramati MessWala – MessMate  
**Branch:** `upgrade-v2`  
**Audit Scope:** `payment.controller.js`, `billing.controller.js`, `customer.controller.js`, `subscription.controller.js`, `payment.routes.js`, `schema.prisma`  

---

## 1. Vulnerabilities & Financial Bugs Found and Fixed

| # | Issue Audited | Risk | Root Cause Found | Fix Implemented & Verified | Status |
|---|---|---|---|---|---|
| 1 | **Double Verification Race Condition (`verifyPayment`)** | Critical | Pre-transaction `if (status === 'VERIFIED')` followed by unconditional `tx.payment.update` allowed two concurrent requests to apply the same payment twice to invoice/advance balance | Replaced with atomic `tx.payment.updateMany({ where: { id, status: 'PENDING' } })`; second/concurrent caller receives HTTP `409 Conflict` (`[200, 409]` proved in test) | **PASS** |
| 2 | **Cross-Customer Invoice Payment IDOR (`createPayment`)** | High | Customer passing another customer's `invoiceId` in `POST /api/payments` could pay/link another customer's invoice | Enforced `invoice.customerId === targetCustomerId` (`403 Forbidden` verified) | **PASS** |
| 3 | **Manual Owner Payment Balance & Excess Bug (`recordManualOwnerPayment`)** | High | Excess payment inflated `paidAmount` without crediting `customer.advanceBalance`; unallocated payments failed to credit `advanceBalance`; lacked `idempotencyKey` | Unified into `applyVerifiedPaymentToLedger(tx)` inside `$transaction` + added `idempotencyKey` (`200 isIdempotent`) | **PASS** |
| 4 | **Duplicate UTR Reference Submissions** | Medium | Customers could re-submit an identical UTR string multiple times while `PENDING` | Blocked duplicate non-empty `transactionRef` on `PENDING`/`VERIFIED` customer submissions (`409 Conflict`) | **PASS** |
| 5 | **Payment/Receipt Number Collisions** | Medium | `PAY-YYYY-NNNN` derived via `count() + 1` collided under concurrency or deletions | Replaced with `generateUniquePaymentNumber(tx)` appending crypto hex suffix | **PASS** |
| 6 | **Invoice Toggle Ledger Mismatch (`toggleInvoiceStatus`)** | Medium | Toggling `PAID -> UNPAID` zeroed `paidAmount` while leaving linked `VERIFIED` Payment records intact | Blocked setting `UNPAID` if verified payment rows exist on the invoice (`409`) | **PASS** |
| 7 | **Same-Month Renewal Unique Constraint Crash (`renewSubscription`)** | High | Renewing within the same month hit Prisma `unique_customer_month_year_invoice` | Safely scans for open `(billingMonth, billingYear)` slot while keeping exact `periodStart`/`periodEnd` dates | **PASS** |
| 8 | **Destructive Customer Deletion Wiping Financial Ledger (`deleteCustomer`)** | High | `prisma.user.delete` cascaded and destroyed invoices, payments, attendance, and subscriptions | Converted `DELETE /api/customers/:id` into atomic soft deactivation (`INACTIVE`, `user.isActive = false`, pauses active subs) preserving all ledger history | **PASS** |
| 9 | **Ledger UI Field Mismatch (`CustomerDetailsPage.jsx`)** | Medium | Read nonexistent `p.paymentDate` / `p.transactionId` / `em.quantity` / `em.totalPrice` and hardcoded `Verified` badge on pending payments | Fixed to `createdAt`, `transactionRef`, `status`, `em.count`, `em.totalAmount` | **PASS** |
| 10 | **Unsupported Payment Method Option (`AdminDashboardPage.jsx`)** | Low | Offered `BANK_TRANSFER` while Prisma enum allows `UPI`, `CASH` only | Restricted UI methods to `UPI` & `CASH` + added backend allowlist (`400`) | **PASS** |

---

## 2. Verified Financial & Security Controls

- **Admin-Only Verification & Mutations:** `PUT /api/payments/:id/verify`, `POST /api/payments/manual-record`, `PUT /api/payments/invoice/:invoiceId/status`, `PUT /api/customers/:id/verify-status` strictly guarded by `authorize(['SUPER_ADMIN', 'ADMIN'])`.
- **Verified-Only Revenue Counting:** `getPaymentManagementStats` and dashboard KPIs strictly aggregate `status: 'VERIFIED'` payments; `PENDING` and `REJECTED` payments are excluded.
- **Secure Receipt PDF Downloads:** `GET /api/payments/:id/receipt/pdf` requires `Authorization: Bearer`, validates customer ownership (`403`), and rejects non-verified records (`400`).
- **No Service-Role Exposure:** Zero `SUPABASE_SERVICE_ROLE_KEY` references exist in `frontend/`.
