-- ==============================================================================
-- Migration: 20261125_upgrade_v2_advance_and_security
-- Baramati Messwala (बारामतीचा डबेवाला)
-- Description: Adds advanceBalance and deliveryRoute to Customer,
--              drops legacy initialPin column (passwords stored as bcrypt hash only),
--              and adds idempotencyKey with unique index to Payment.
-- Safe for 1,127+ live production records.
-- ==============================================================================

-- 1. AlterTable Customer: Add advance balance and delivery route
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "advanceBalance" DECIMAL(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "deliveryRoute" TEXT;

-- 2. AlterTable Customer: Remove plain-text initialPin column for security hardening
ALTER TABLE "Customer" DROP COLUMN IF EXISTS "initialPin";

-- 3. AlterTable Payment: Add idempotencyKey for duplicate payment prevention
ALTER TABLE "Payment" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;

-- 4. CreateIndex: Unique constraint on Payment.idempotencyKey (allows multiple NULLs in Postgres)
CREATE UNIQUE INDEX IF NOT EXISTS "Payment_idempotencyKey_key" ON "Payment"("idempotencyKey");
