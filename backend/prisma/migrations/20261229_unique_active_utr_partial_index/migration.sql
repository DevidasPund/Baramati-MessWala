-- Enforce database-level duplicate UTR protection for non-rejected payments
-- Case-insensitive and whitespace-trimmed, allowing rejected UTRs to be resubmitted if needed.
CREATE UNIQUE INDEX IF NOT EXISTS "unique_active_payment_transaction_ref"
ON "Payment" (LOWER(BTRIM("transactionRef")))
WHERE "transactionRef" IS NOT NULL
  AND BTRIM("transactionRef") <> ''
  AND "status" <> 'REJECTED';
