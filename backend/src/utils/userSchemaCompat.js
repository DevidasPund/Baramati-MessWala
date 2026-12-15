export const isMissingMustChangePasswordColumnError = (err) => {
  if (!err || err.code !== 'P2022') return false;
  const col = String(err.meta?.column || '').toLowerCase();
  const msg = String(err.message || '').toLowerCase();
  return (
    col.includes('must_change_password') ||
    col.includes('mustchangepassword') ||
    msg.includes('must_change_password') ||
    msg.includes('mustchangepassword')
  );
};

export const buildLegacyUserSelect = ({ activeSubscriptionOnly = false } = {}) => ({
  id: true,
  email: true,
  passwordHash: true,
  role: true,
  isActive: true,
  lastLogin: true,
  createdAt: true,
  updatedAt: true,
  customer: activeSubscriptionOnly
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

export const withUserMustChangePasswordFallback = async (primaryFn, fallbackFn) => {
  try {
    return await primaryFn();
  } catch (err) {
    if (isMissingMustChangePasswordColumnError(err)) {
      console.warn(
        '[Prisma Schema Compat] User.must_change_password column missing in DB; using legacy User projection. Apply migration 20261214_user_must_change_password.'
      );
      return fallbackFn();
    }
    throw err;
  }
};
