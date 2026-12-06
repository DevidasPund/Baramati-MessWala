# DATABASE_MIGRATION_AUDIT.md

**Project:** MessMate — Baramati Messwala  
**Branch:** `upgrade-v2`  
**Audit Date:** 2026-12-06  
**Source Databases:** Local PostgreSQL (`127.0.0.1:5433/messmate_staging`) & Production Supabase PostgreSQL  
**Target Database:** Firebase Cloud Firestore  

## 1. Discovered Backend Stack & ORM
- **Runtime:** Node.js (ES Modules `"type": "module"`) + Express `^4.21.2` (`backend/src/app.js`, `backend/src/server.js`)
- **ORM:** Prisma ORM `^6.4.0` (`@prisma/client`, `prisma`), configured in `backend/prisma/schema.prisma` (`provider = "postgresql"`).
- **Existing Firebase SDK:** `firebase-admin ^14.5.1` already installed in `backend/package.json` with bootstrapper in `backend/src/config/firebase.js` (supports `FIREBASE_SERVICE_ACCOUNT_KEY`, `backend/firebase-service-account.json`, or `FIREBASE_PROJECT_ID`/`FIREBASE_CLIENT_EMAIL`/`FIREBASE_PRIVATE_KEY`).
- **Authentication:** Custom JWT (`jsonwebtoken ^9.0.2`) + `bcryptjs ^3.0.2` password/PIN hashing (`backend/src/controllers/auth.controller.js`, `backend/src/middleware/auth.js`).
- **Scheduled Jobs:** `node-cron ^3.0.3` in `backend/src/jobs/cronJobs.js`.
- **File Uploads & Storage:** `multer ^1.4.5-lts.1` (`backend/src/middleware/upload.js`) + Supabase Storage / local `uploads/` fallback (`backend/src/integrations/storage.js`).
- **Exports & Documents:** `pdfkit ^0.16.0` (`pdfInvoice.js`), `xlsx ^0.18.5` (`excelExport.js`), `qrcode ^1.5.4`.

## 2. Prisma Models (20 Tables) & PostgreSQL-Specific Features
1. `User`, `Customer`, `Staff` (1:1 `userId` relations, unique `email`, `phone`, `customerCode`, `staffCode`, `qrToken`)
2. `SubscriptionPlan`, `Subscription` (foreign keys `customerId`, `planId`, `Decimal(10, 2)` money fields)
3. `Attendance` (composite unique constraint `(customerId, date, mealType)` preventing duplicate scans per meal/day)
4. `FoodMenu` (unique `(date, mealType)`)
5. `ExtraMeal`, `MealRequest`, `DailyDabba`
6. `Invoice`, `InvoiceItem`, `Payment` (unique `invoiceNumber`, `paymentNumber`, `(customerId, billingMonth)`)
7. `Notification`, `Feedback`, `Complaint`, `BusinessSettings`, `AuditLog`, `PasswordResetToken`, `MessQrSession`

## 3. PostgreSQL Patterns Requiring Firestore Adaptation
- **Relational Joins (`include`):** Customer + active Subscription + Plan, Invoice + InvoiceItems + Payments must be resolved via explicit batch document lookups or denormalized summary references.
- **Composite Unique Constraints:** `(customerId, date, mealType)` on `Attendance` and `(customerId, billingMonth)` on `Invoice` must use deterministic composite document IDs (e.g., `${customerId}_${dateStr}_${mealType}`) + `db.runTransaction()`.
- **`Decimal(10, 2)` Precision:** Converted safely to integer paise (`amountPaise`) or rounded 2-decimal `Number` (`Math.round(val * 100) / 100`) to avoid IEEE-754 drift.
- **Prisma `$transaction`:** Mapped directly to Firestore `runTransaction()` (up to 500 writes per batch/transaction).
