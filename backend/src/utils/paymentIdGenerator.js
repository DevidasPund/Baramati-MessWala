/**
 * Canonical Payment ID Generator: PAY-<YYYY>-<customerNo>-<000001>
 * - Single 4-digit year (no double-year bug such as PAY-2026-2026-001)
 * - Extracts the customer number cleanly from customerCode (e.g. BMW-2026-001 -> 001)
 * - Uses 6-digit zero-padded monotonic sequence scoped to (year, customerNo)
 */

export const extractCustomerNumber = (customerCode) => {
  if (!customerCode || typeof customerCode !== 'string') return '000';
  const cleaned = customerCode.trim().toUpperCase();
  const segments = cleaned.split('-').filter(Boolean);

  // Typical format: BMW-2026-001 -> take segment after 4-digit year
  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = segments[i];
    if (/^\d{1,5}$/.test(seg) && !(seg.length === 4 && seg.startsWith('20'))) {
      return seg.padStart(3, '0');
    }
  }

  const digits = cleaned.replace(/\D/g, '');
  if (digits.length > 4 && digits.startsWith('20')) {
    return digits.slice(4).padStart(3, '0');
  }
  return digits ? digits.slice(-3).padStart(3, '0') : '000';
};

export const generateNextPaymentNumber = async (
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
  const prefix = `PAY-${targetYear}-${customerNo}-`;

  if (typeof tx?.$executeRaw === 'function') {
    try {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${prefix}))`;
    } catch {
      // Safe fallback when running against mock or non-PostgreSQL transaction objects
    }
  }

  let maxSeq = 0;
  if (tx?.payment?.findMany) {
    const existing = await tx.payment.findMany({
      where: {
        paymentNumber: { startsWith: prefix },
      },
      select: { paymentNumber: true },
    });

    for (const row of existing) {
      const pn = row.paymentNumber || '';
      if (!pn.startsWith(prefix)) continue;
      const tail = pn.slice(prefix.length);
      if (/^\d+$/.test(tail)) {
        const parsed = parseInt(tail, 10);
        if (parsed > maxSeq) maxSeq = parsed;
      }
    }
  }

  const nextSeq = maxSeq + 1 + Math.max(0, Number(retryOffset) || 0);
  return `${prefix}${String(nextSeq).padStart(6, '0')}`;
};
