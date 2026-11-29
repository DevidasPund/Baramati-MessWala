/**
 * CUSTOMER CODE GENERATOR UTILITY
 * Baramati Messwala (बारामतीचा डबेवाला)
 * 
 * Generates unique, monotonic, collision-safe customer codes in format:
 * BMW-YYYY-NNN (e.g., BMW-2026-001, BMW-2026-002, ..., BMW-2026-1128)
 * 
 * Key architectural guarantees:
 * 1. Safe against record deletion (does NOT use count()).
 * 2. Concurrency-safe: utilizes PostgreSQL transaction-level advisory locks to serialize code assignment.
 * 3. Collision-resilient: wraps creation with optimistic retry loop for race recovery.
 * 4. Preserves business standard format BMW-YYYY-NNN (pads to 3 digits min, expands naturally for 1000+).
 */

/**
 * Parses a list of customer codes and returns the highest numeric sequence for a given prefix.
 * @param {Array<{ customerCode: string } | string>} codes 
 * @param {string} prefix e.g. "BMW-2026-"
 * @returns {number} The maximum integer sequence found, or 0 if none found.
 */
export function parseMaxSequence(codes, prefix) {
  let maxSequence = 0;
  if (!Array.isArray(codes)) return 0;

  for (const item of codes) {
    const code = typeof item === 'string' ? item : item?.customerCode;
    if (typeof code === 'string' && code.startsWith(prefix)) {
      const suffix = code.slice(prefix.length);
      // Ensure suffix starts with a numeric sequence
      const numMatch = suffix.match(/^(\d+)/);
      if (numMatch) {
        const num = parseInt(numMatch[1], 10);
        if (!isNaN(num) && num > maxSequence) {
          maxSequence = num;
        }
      }
    }
  }

  return maxSequence;
}

/**
 * Generates the next sequential customerCode for the current/target year.
 * @param {object} prismaClient PrismaClient instance or transaction client
 * @param {number} [targetYear] Optional target year (defaults to current calendar year)
 * @returns {Promise<string>} Next unique customerCode (e.g. BMW-2026-001)
 */
export async function getNextCustomerCode(prismaClient, targetYear = new Date().getFullYear()) {
  const prefix = `BMW-${targetYear}-`;

  // 1. Transaction-level advisory lock (PostgreSQL only)
  // Ensures concurrent transactions wait their turn rather than generating duplicate codes
  if (prismaClient && typeof prismaClient.$executeRawUnsafe === 'function') {
    try {
      await prismaClient.$executeRawUnsafe(
        `SELECT pg_advisory_xact_lock(hashtext('customer_code_sequence_${targetYear}'))`
      );
    } catch {
      // Gracefully continue if engine or mock DB doesn't support pg_advisory_xact_lock
    }
  }

  // 2. Fetch existing codes matching the current year's prefix
  const existingRecords = await prismaClient.customer.findMany({
    where: {
      customerCode: {
        startsWith: prefix,
      },
    },
    select: {
      customerCode: true,
    },
  });

  // 3. Compute maximum sequence number
  const maxSequence = parseMaxSequence(existingRecords, prefix);
  const nextSequence = maxSequence + 1;

  // 4. Format with at least 3 digits (e.g. 001..999, 1000..99999)
  const paddedNumber = nextSequence < 1000
    ? String(nextSequence).padStart(3, '0')
    : String(nextSequence);

  return `${prefix}${paddedNumber}`;
}

/**
 * Executes a customer creation transaction callback with automated collision retry.
 * If a unique constraint violation (P2002) occurs on customerCode, it retries with exponential backoff.
 * @param {Function} creationFn Async function that performs the Prisma transaction
 * @param {number} [maxRetries=5] Maximum retry attempts
 * @returns {Promise<any>} Result of creationFn
 */
export async function executeCustomerCreationWithRetry(creationFn, maxRetries = 5) {
  let attempt = 0;

  while (attempt < maxRetries) {
    try {
      return await creationFn();
    } catch (error) {
      attempt++;

      // Check if the error is a Prisma P2002 unique constraint on customerCode
      const isTargetCode =
        error?.code === 'P2002' &&
        (
          error?.meta?.target?.includes('customerCode') ||
          (Array.isArray(error?.meta?.target) && error.meta.target.some((f) => String(f).toLowerCase().includes('customercode'))) ||
          String(error?.message || '').toLowerCase().includes('customercode')
        );

      if (isTargetCode && attempt < maxRetries) {
        // Exponential backoff with random jitter (e.g. 25ms, 50ms, 100ms)
        const delay = 25 * Math.pow(2, attempt) + Math.floor(Math.random() * 25);
        await new Promise((res) => setTimeout(res, delay));
        continue;
      }

      // Re-throw non-collision or exhausted errors
      throw error;
    }
  }
}
