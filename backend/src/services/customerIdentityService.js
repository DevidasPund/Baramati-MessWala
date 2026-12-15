import prisma from '../config/db.js';
import {
  normalizeIndianMobileStrict,
  sanitizeTenDigitPhone,
  buildPhoneLookupCandidates,
} from '../utils/phoneSanitizer.js';
import {
  buildLegacyUserSelect,
  withUserMustChangePasswordFallback,
} from '../utils/userSchemaCompat.js';

const buildUserInclude = (includeSubscriptions = false) => ({
  customer: includeSubscriptions
    ? {
        include: {
          subscriptions: {
            where: { status: 'ACTIVE' },
            include: { plan: true },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      }
    : true,
  staff: true,
});

const phonesMatchCanonical = (storedPhone, normalizedTenDigit) => {
  const strict = normalizeIndianMobileStrict(storedPhone);
  if (strict.valid) return strict.phone === normalizedTenDigit;
  return sanitizeTenDigitPhone(storedPhone) === normalizedTenDigit;
};

/**
 * Canonical customer account lookup by normalized 10-digit Indian mobile number.
 * Used identically by both registration duplicate checks and customer login so they never disagree.
 */
export const findCustomerAccountByPhone = async (
  rawPhone,
  { db = prisma, includeSubscriptions = false } = {}
) => {
  const strict = normalizeIndianMobileStrict(rawPhone);
  const normalizedPhone = strict.valid ? strict.phone : sanitizeTenDigitPhone(rawPhone);
  if (!normalizedPhone) {
    return { status: 'NOT_FOUND', normalizedPhone: null, customer: null, user: null };
  }

  const candidates = buildPhoneLookupCandidates(normalizedPhone);
  const orWhere = [
    ...candidates.map((phone) => ({ phone })),
    { phone: { contains: normalizedPhone } },
  ];

  const queryCustomers = async () => {
    if (typeof db.customer?.findMany === 'function') {
      return withUserMustChangePasswordFallback(
        () =>
          db.customer.findMany({
            where: { OR: orWhere },
            include: { user: { include: buildUserInclude(includeSubscriptions) } },
            orderBy: { createdAt: 'asc' },
          }),
        () =>
          db.customer.findMany({
            where: { OR: orWhere },
            include: {
              user: { select: buildLegacyUserSelect({ activeSubscriptionOnly: includeSubscriptions }) },
            },
            orderBy: { createdAt: 'asc' },
          })
      );
    }

    // Fallback for minimal test mocks that only implement findFirst
    const first = await withUserMustChangePasswordFallback(
      () =>
        db.customer.findFirst({
          where: { OR: orWhere },
          include: { user: { include: buildUserInclude(includeSubscriptions) } },
        }),
      () =>
        db.customer.findFirst({
          where: { OR: orWhere },
          include: {
            user: { select: buildLegacyUserSelect({ activeSubscriptionOnly: includeSubscriptions }) },
          },
        })
    );
    return first ? [first] : [];
  };

  const rawMatches = await queryCustomers();
  const matchedCustomers = (rawMatches || []).filter((c) =>
    phonesMatchCanonical(c?.phone, normalizedPhone)
  );

  if (matchedCustomers.length > 0) {
    // Prefer a customer record that has an active CUSTOMER user relationship
    const withValidUser =
      matchedCustomers.find((c) => c.user && c.user.role === 'CUSTOMER' && c.user.isActive) ||
      matchedCustomers.find((c) => Boolean(c.user)) ||
      matchedCustomers[0];

    if (!withValidUser.user) {
      return {
        status: 'ORPHANED_CUSTOMER',
        normalizedPhone,
        customer: withValidUser,
        user: null,
        duplicateCount: matchedCustomers.length,
      };
    }

    const hydratedUser = withValidUser.user.customer
      ? withValidUser.user
      : { ...withValidUser.user, customer: withValidUser };

    return {
      status: 'FOUND',
      normalizedPhone,
      customer: withValidUser,
      user: hydratedUser,
      duplicateCount: matchedCustomers.length,
    };
  }

  // Secondary check: synthetic customer email user if customer phone query returned empty
  const syntheticEmail = `${normalizedPhone}@customer.baramatimesswala.com`;
  const userBySyntheticEmail = await withUserMustChangePasswordFallback(
    () =>
      db.user.findUnique({
        where: { email: syntheticEmail },
        include: buildUserInclude(includeSubscriptions),
      }),
    () =>
      db.user.findUnique({
        where: { email: syntheticEmail },
        select: buildLegacyUserSelect({ activeSubscriptionOnly: includeSubscriptions }),
      })
  );

  if (userBySyntheticEmail) {
    return {
      status: userBySyntheticEmail.customer ? 'FOUND' : 'ORPHANED_USER',
      normalizedPhone,
      customer: userBySyntheticEmail.customer || null,
      user: userBySyntheticEmail,
      duplicateCount: 1,
    };
  }

  return {
    status: 'NOT_FOUND',
    normalizedPhone,
    customer: null,
    user: null,
    duplicateCount: 0,
  };
};
