-- Safe additive migration: track mandatory first/reset password change across all roles
ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS "must_change_password" BOOLEAN NOT NULL DEFAULT false;

-- Synchronize existing Customer mustChangePassword flags onto User records
UPDATE "User" u
SET "must_change_password" = true
FROM "Customer" c
WHERE c."userId" = u."id"
  AND c."mustChangePassword" = true;
