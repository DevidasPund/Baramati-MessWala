# MessMate – Cloud Firestore Schema & Security Design

**Project:** MessMate – Baramati Messwala  
**Rules:** `firestore.rules` (server-only financial/attendance writes; strict owner read scoping)  
**Indexes:** `firestore.indexes.json`

---

## 1. Collections & Document Keys

| Collection | Document ID Strategy | Primary Fields & References | Access Scope |
| :--- | :--- | :--- | :--- |
| `users` | `User.id` (UUID = Firebase Auth `uid`) | `id`, `email`, `phone`, `role` (`SUPER_ADMIN`/`ADMIN`/`STAFF`/`CUSTOMER`), `isActive`, `hasPasswordHash` *(never `passwordHash`)* | Owner or Admin read; server-only write |
| `customers` | `Customer.id` (UUID) | `id`, `userId`, `customerCode`, `name`, `phone`, `notes`, `status`, `advanceBalance` (integer paise/Decimal), `qrToken` | Owner or Staff/Admin read; limited owner profile update (`name`, `address`, `emergencyContact`, `updatedAt`) |
| `staff` | `Staff.id` (UUID) | `id`, `userId`, `staffCode`, `name`, `phone`, `role`, `isActive` | Staff/Admin read; server-only write |
| `subscriptionPlans` | `SubscriptionPlan.id` | `id`, `code` (`M-LUNCH-ONLY` ₹1,800, `M-FULL-2MEAL` ₹3,500), `name`, `durationDays` (`30`), `price`, `includedMeals`, `isActive` | Public read; Admin write |
| `subscriptions` | `Subscription.id` | `id`, `customerId`, `planId`, `startDate`, `endDate`, `amount`, `discount`, `status` | Owning customer or Staff/Admin read; server-only write |
| `attendance` | `${customerId}_${YYYY-MM-DD}_${mealType}` | `id`, `customerId`, `date` (IST), `mealType`, `method`, `markedByUserId`, `scannedAt` | Owning customer or Staff/Admin read; server-only atomic transaction write |
| `foodMenu` / `mealMenus` | `FoodMenu.id` | `id`, `dayOfWeek`, `mealType`, `title`, `items`, `isActive` | Public read; Admin write |
| `foodItems` | `FoodItem.id` | `id`, `name`, `category`, `price`, `imageUrl`, `isAvailable` | Public read; Admin write |
| `extraMeals` | `ExtraMeal.id` | `id`, `customerId`, `date`, `mealType`, `quantity`, `totalPrice`, `status` | Owning customer or Staff/Admin read; server-only write |
| `mealRequests` / `mealSkipRequests` | `MealRequest.id` | `id`, `customerId`, `date`, `mealType`, `requestType`, `reason`, `status` | Owning customer or Admin read; server-only write |
| `invoices` | `Invoice.id` | `id`, `customerId`, `invoiceNumber`, `billingMonth`, `totalAmount`, `paidAmount`, `balanceDue`, `status` | Owning customer or Admin read; server-only write |
| `invoiceItems` | `InvoiceItem.id` | `id`, `invoiceId`, `customerId`, `itemType`, `description`, `quantity`, `unitPrice`, `amount` | Owning customer or Admin read; server-only write |
| `payments` | `Payment.id` | `id`, `customerId`, `invoiceId`, `amount`, `paymentMethod`, `transactionRef`, `screenshotUrl` (private path), `status`, `verifiedByUserId` | Owning customer or Admin read; server-only write |
| `notifications` | `Notification.id` | `id`, `userId`, `customerId`, `title`, `message`, `type`, `isRead`, `readAt` | Owner/Admin read; owner may update `isRead`/`readAt` only |
| `complaints` | `Complaint.id` | `id`, `customerId`, `subject`, `description`, `status`, `adminResponse` | Owning customer or Admin read; server-only write |
| `feedback` | `Feedback.id` | `id`, `customerId`, `rating`, `comments`, `mealType` | Owning customer or Admin read; server-only write |
| `businessSettings` | `default` | `businessName`, `phone`, `address`, `upiId`, `upiPayeeName`, `extraBreakfastPrice`, `extraLunchPrice`, `extraDinnerPrice` | Public read; Admin write |
| `auditLogs` | `AuditLog.id` | `id`, `userId` (nullable on user delete), `action`, `entityType`, `entityId`, `createdAt` | Admin read-only; server-only write |
| `passwordResets` / `passwordResetRequests` | `PasswordResetToken.id` | `id`, `userId`, `hasTokenHash` *(never raw token/hash)*, `expiresAt`, `used` | Server-only (`allow read, write: if false`) |

---

## 2. SUPER_ADMIN Bootstrap Policy
1. Check `users` where `role == 'SUPER_ADMIN'` before creating any bootstrap account.
2. Preserve existing `SUPER_ADMIN` accounts and never duplicate them.
3. Assign Custom Claims (`role: 'SUPER_ADMIN'`) via Firebase Admin SDK only and record `ADMIN_BOOTSTRAP` in `auditLogs`.
4. Never hardcode production passwords or PINs in source files.
