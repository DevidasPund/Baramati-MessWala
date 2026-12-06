# FIRESTORE_SCHEMA_DESIGN.md

## 1. Collection & Document ID Strategy
All migrated documents preserve their original PostgreSQL UUID `id` as the Firestore document ID (except composite-uniqueness collections where deterministic IDs prevent duplicates atomically):

| Firestore Collection | Document ID Strategy | Key References |
|---|---|---|
| `users` | `user.id` (UUID) | `email`, `phone`, `role`, `isActive` |
| `customers` | `customer.id` (UUID) | `userId`, `customerCode`, `phone`, `qrToken`, `status`, `advanceBalance` |
| `staff` | `staff.id` (UUID) | `userId`, `staffCode` |
| `subscriptionPlans` | `plan.id` (UUID) | `code`, `price`, `durationDays`, `includedMeals`, `isActive` |
| `subscriptions` | `subscription.id` (UUID) | `customerId`, `planId`, `status`, `startDate`, `endDate`, `amount` |
| `attendance` | `${customerId}_${dateYmd}_${mealType}` | `id`, `customerId`, `date`, `mealType`, `scannedAt` |
| `mealBookings` | `extraMeal.id` / `mealRequest.id` | `bookingType` (`EXTRA_MEAL` \| `MEAL_REQUEST`), `customerId`, `date`, `status` |
| `invoices` | `invoice.id` (UUID) | `customerId`, `billingMonth`, `invoiceNumber`, `totalAmount`, `paidAmount`, `balanceDue`, `status` |
| `invoiceItems` | `item.id` (UUID) | `invoiceId`, `itemType`, `amount` |
| `payments` | `payment.id` (UUID) | `customerId`, `invoiceId`, `paymentNumber`, `amount`, `status`, `transactionRef` |
| `notifications` | `notification.id` (UUID) | `userId`, `isRead`, `createdAt` |
| `feedback` | `feedback.id` (UUID) | `customerId`, `rating`, `createdAt` |
| `complaints` | `complaint.id` (UUID) | `customerId`, `status`, `createdAt` |
| `businessSettings` | `settings.id` (UUID) | `businessName`, `upiId`, timings & pricing |
| `auditLogs` | `log.id` (UUID) | `userId`, `action`, `entityType`, `entityId`, `createdAt` |
| `passwordResets` | `reset.id` (UUID) | `userId`, `tokenHash`, `expiresAt`, `used` |

## 2. Composite Indexes (`firestore.indexes.json`)
Existing indexes cover `attendance(customerId, scannedAt DESC)`, `attendance(date, mealType)`, `invoices(customerId, billingMonth DESC)`, `payments(status, createdAt DESC)`, and `notifications(userId, createdAt DESC)`. Additional recommended indexes for full parity:
- `subscriptions`: `(customerId ASC, createdAt DESC)` and `(status ASC, endDate ASC)`
- `customers`: `(status ASC, createdAt DESC)`
- `mealBookings`: `(customerId ASC, date DESC)` and `(status ASC, createdAt DESC)`
- `auditLogs`: `(entityType ASC, createdAt DESC)`

## 3. Security & Transaction Boundaries
- **Backend-Only Admin SDK:** React frontend never holds Firebase Admin keys and never queries Firestore directly for protected business records.
- **Transactions:** Payment verification (`payments` status `PENDING` → `VERIFIED` + `invoices.paidAmount`/`balanceDue` + `customers.advanceBalance`) and QR Attendance (`attendance/${customerId}_${date}_${mealType}` existence check + create) execute inside `db.runTransaction()`.
- **Credentials Hygiene:** `passwordHash` stays server-side only; plaintext passwords/PINs are never written to Firestore.
