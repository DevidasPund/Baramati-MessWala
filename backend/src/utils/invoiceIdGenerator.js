/**
 * Canonical Invoice ID Generator: INV-<YYYY>-<customerNo>-<000001>
 * - Single 4-digit year (no double-year bug such as INV-2026-2026-047)
 * - Reuses extractCustomerNumber from paymentIdGenerator.js
 * - Uses 6-digit zero-padded monotonic sequence scoped to (year, customerNo)
 * - Uses transaction-scoped PostgreSQL advisory lock when inside a Prisma transaction
 */

import { extractCustomerNumber } from './paymentIdGenerator.js';

export const generateNextInvoiceNumber = async (
  tx,
  { customerId = null, customerCode = null, year = null, retryOffset = 0 } = {}
) => {
  const targetYear = Number(year) || new Date().getFullYear();

  let resolvedCode = customerCode;
  if (!resolvedCode && customerId && tx?.customer?.findUnique) {
    const cust = await tx.customer.findUnique({
      where: { id: customerId },
      select: { customerCode: true },
    });
    resolvedCode = cust?.customerCode || null;
  }

  const customerNo = extractCustomerNumber(resolvedCode);
  const prefix = `INV-${targetYear}-${customerNo}-`;

  if (typeof tx?.$executeRaw === 'function') {
    try {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${prefix}))`;
    } catch {
      // Safe fallback when running against mock or non-PostgreSQL transaction objects
    }
  }

  let maxSeq = 0;
  if (tx?.invoice?.findMany) {
    const existing = await tx.invoice.findMany({
      where: {
        invoiceNumber: { startsWith: prefix },
      },
      select: { invoiceNumber: true },
    });

    for (const row of existing) {
      const invNo = row.invoiceNumber || '';
      if (!invNo.startsWith(prefix)) continue;
      const tail = invNo.slice(prefix.length);
      if (/^\d+$/.test(tail)) {
        const parsed = parseInt(tail, 10);
        if (parsed > maxSeq) maxSeq = parsed;
      }
    }
  }

  const nextSeq = maxSeq + 1 + Math.max(0, Number(retryOffset) || 0);
  return `${prefix}${String(nextSeq).padStart(6, '0')}`;
};
