import { Prisma } from '@prisma/client';
import prisma from '../config/db.js';
import { countActiveCustomers } from './activeCustomerService.js';
import { classifyCustomerBillingMode } from './billingCalculator.js';
import { getTodayIST } from '../utils/timezone.js';

const getCurrentMonthBoundsStringsIST = (now = new Date()) => {
  const todayStr = getTodayIST(now);
  const [y, m] = todayStr.split('-');
  const lastDay = new Date(Number(y), Number(m), 0).getDate();
  return {
    startOfMonthStr: `${y}-${m}-01`,
    endOfMonthStr: `${y}-${m}-${String(lastDay).padStart(2, '0')}`,
  };
};

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 20;
export const MAX_PAGE_LIMIT = 100;
export const MAX_SEARCH_LENGTH = 100;

const ALLOWED_STATUS_FILTERS = new Set([
  'ALL',
  'ACTIVE',
  'APPROVED',
  'INACTIVE',
  'PENDING_APPROVAL',
  'PAUSED',
  'SUSPENDED',
  'REJECTED',
  'EXPIRING_SOON',
]);

const ALLOWED_PAYMENT_FILTERS = new Set(['ALL', 'UNPAID', 'PAID']);

const ADMIN_SORT_CONFIG = {
  newest: { type: 'prisma', field: 'createdAt', fixedDir: 'desc' },
  oldest: { type: 'prisma', field: 'createdAt', fixedDir: 'asc' },
  createdAt: { type: 'prisma', field: 'createdAt', defaultDir: 'desc' },
  name: { type: 'prisma', field: 'name', defaultDir: 'asc' },
  name_asc: { type: 'prisma', field: 'name', fixedDir: 'asc' },
  name_desc: { type: 'prisma', field: 'name', fixedDir: 'desc' },
  customerCode: { type: 'prisma', field: 'customerCode', defaultDir: 'asc' },
  phone: { type: 'prisma', field: 'phone', defaultDir: 'asc' },
  status: { type: 'prisma', field: 'status', defaultDir: 'asc' },
  outstanding_desc: { type: 'computed', key: 'outstanding', fixedDir: 'desc' },
  expiry_asc: { type: 'computed', key: 'expiry', fixedDir: 'asc' },
};

const STAFF_SORT_CONFIG = {
  name: { type: 'prisma', field: 'name', defaultDir: 'asc' },
  name_asc: { type: 'prisma', field: 'name', fixedDir: 'asc' },
  name_desc: { type: 'prisma', field: 'name', fixedDir: 'desc' },
  customerCode: { type: 'prisma', field: 'customerCode', defaultDir: 'asc' },
  phone: { type: 'prisma', field: 'phone', defaultDir: 'asc' },
  status: { type: 'prisma', field: 'status', defaultDir: 'asc' },
  newest: { type: 'prisma', field: 'createdAt', fixedDir: 'desc' },
  oldest: { type: 'prisma', field: 'createdAt', fixedDir: 'asc' },
  createdAt: { type: 'prisma', field: 'createdAt', defaultDir: 'desc' },
};

export const SAFE_ADMIN_CUSTOMER_SELECT = {
  id: true,
  userId: true,
  customerCode: true,
  name: true,
  phone: true,
  email: true,
  address: true,
  emergencyContact: true,
  profilePhoto: true,
  joiningDate: true,
  status: true,
  approvedAt: true,
  rejectionReason: true,
  phoneVerified: true,
  notes: true,
  advanceBalance: true,
  deliveryRoute: true,
  createdAt: true,
  updatedAt: true,
  subscriptions: {
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: {
      id: true,
      planId: true,
      startDate: true,
      endDate: true,
      amount: true,
      discount: true,
      paidAmount: true,
      status: true,
      autoRenewal: true,
      createdAt: true,
      plan: {
        select: {
          id: true,
          name: true,
          code: true,
          planType: true,
          durationDays: true,
          price: true,
          includedMeals: true,
        },
      },
    },
  },
  invoices: {
    where: {
      status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] },
      balanceDue: { gt: 0 },
    },
    select: {
      id: true,
      invoiceNumber: true,
      balanceDue: true,
      dueDate: true,
      status: true,
    },
  },
  payments: {
    orderBy: { createdAt: 'desc' },
    take: 5,
    select: {
      id: true,
      paymentNumber: true,
      amount: true,
      paymentMethod: true,
      transactionRef: true,
      status: true,
      verifiedById: true,
      verifiedAt: true,
      createdAt: true,
    },
  },
};

export const SAFE_STAFF_CUSTOMER_SELECT = {
  id: true,
  name: true,
  customerCode: true,
  phone: true,
  status: true,
  subscriptions: {
    where: { status: 'ACTIVE' },
    take: 1,
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      status: true,
      endDate: true,
      plan: {
        select: { name: true, includedMeals: true },
      },
    },
  },
};

export class CustomerQueryValidationError extends Error {
  constructor(message, code = 'INVALID_QUERY_PARAM', statusCode = 400) {
    super(message);
    this.name = 'CustomerQueryValidationError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

const parsePositiveIntParam = (rawValue, paramName, defaultValue) => {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return defaultValue;
  }
  const normalized = String(rawValue).trim();
  if (!/^\d+$/.test(normalized)) {
    throw new CustomerQueryValidationError(
      `Invalid '${paramName}' parameter. Must be a positive integer.`,
      'INVALID_PAGINATION'
    );
  }
  const parsed = Number.parseInt(normalized, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new CustomerQueryValidationError(
      `Invalid '${paramName}' parameter. Must be at least 1.`,
      'INVALID_PAGINATION'
    );
  }
  return parsed;
};

const parseSortParams = (rawSortBy, rawSortOrder, sortConfig, defaultSortKey) => {
  const sortKey =
    rawSortBy === undefined || rawSortBy === null || String(rawSortBy).trim() === ''
      ? defaultSortKey
      : String(rawSortBy).trim();

  const entry = sortConfig[sortKey];
  if (!entry) {
    throw new CustomerQueryValidationError(
      `Invalid 'sortBy' parameter '${sortKey}'.`,
      'INVALID_SORT_FIELD'
    );
  }

  let normalizedOrder;
  if (rawSortOrder !== undefined && rawSortOrder !== null && String(rawSortOrder).trim() !== '') {
    const candidate = String(rawSortOrder).trim().toLowerCase();
    if (candidate !== 'asc' && candidate !== 'desc') {
      throw new CustomerQueryValidationError(
        `Invalid 'sortOrder' parameter '${rawSortOrder}'. Must be 'asc' or 'desc'.`,
        'INVALID_SORT_ORDER'
      );
    }
    normalizedOrder = candidate;
  }

  const direction = entry.fixedDir || normalizedOrder || entry.defaultDir || 'asc';

  return {
    sortKey,
    direction,
    config: entry,
  };
};

export const parseAdminCustomerQuery = (query = {}) => {
  const page = parsePositiveIntParam(query.page, 'page', DEFAULT_PAGE);
  const requestedLimit = parsePositiveIntParam(query.limit, 'limit', DEFAULT_LIMIT);
  const limit = Math.min(MAX_PAGE_LIMIT, requestedLimit);
  const skip = (page - 1) * limit;

  const rawSearch = query.search ?? query.q ?? '';
  const search = String(rawSearch).trim().slice(0, MAX_SEARCH_LENGTH);

  const status =
    query.status === undefined || query.status === null || String(query.status).trim() === ''
      ? 'ALL'
      : String(query.status).trim().toUpperCase();
  if (!ALLOWED_STATUS_FILTERS.has(status)) {
    throw new CustomerQueryValidationError(
      `Invalid 'status' filter '${query.status}'.`,
      'INVALID_FILTER'
    );
  }

  const paymentStatus =
    query.paymentStatus === undefined ||
    query.paymentStatus === null ||
    String(query.paymentStatus).trim() === ''
      ? 'ALL'
      : String(query.paymentStatus).trim().toUpperCase();
  if (!ALLOWED_PAYMENT_FILTERS.has(paymentStatus)) {
    throw new CustomerQueryValidationError(
      `Invalid 'paymentStatus' filter '${query.paymentStatus}'.`,
      'INVALID_FILTER'
    );
  }

  const planId =
    query.planId === undefined || query.planId === null || String(query.planId).trim() === ''
      ? 'ALL'
      : String(query.planId).trim();

  const sort = parseSortParams(query.sortBy, query.sortOrder, ADMIN_SORT_CONFIG, 'newest');

  return {
    page,
    limit,
    skip,
    search,
    status,
    paymentStatus,
    planId,
    sort,
  };
};

export const parseStaffCustomerQuery = (query = {}) => {
  const page = parsePositiveIntParam(query.page, 'page', DEFAULT_PAGE);
  const requestedLimit = parsePositiveIntParam(query.limit, 'limit', DEFAULT_LIMIT);
  const limit = Math.min(MAX_PAGE_LIMIT, requestedLimit);
  const skip = (page - 1) * limit;

  const rawSearch = query.search ?? query.q ?? '';
  const search = String(rawSearch).trim().slice(0, MAX_SEARCH_LENGTH);

  const status =
    query.status === undefined || query.status === null || String(query.status).trim() === ''
      ? 'ALL'
      : String(query.status).trim().toUpperCase();
  if (!ALLOWED_STATUS_FILTERS.has(status)) {
    throw new CustomerQueryValidationError(
      `Invalid 'status' filter '${query.status}'.`,
      'INVALID_FILTER'
    );
  }

  const sort = parseSortParams(query.sortBy, query.sortOrder, STAFF_SORT_CONFIG, 'name');

  return {
    page,
    limit,
    skip,
    search,
    status,
    sort,
  };
};

const escapeSqlLike = (value) => value.replace(/[\\%_]/g, '\\$&');

export const buildCustomerWhere = (
  { search, status, planId, paymentStatus, includeEmailSearch = true },
  now = new Date()
) => {
  const in7Days = new Date(now.getTime() + 7 * 86400000);
  const andConditions = [];

  if (status && status !== 'ALL') {
    if (status === 'ACTIVE' || status === 'APPROVED') {
      andConditions.push({ status: { in: ['ACTIVE', 'APPROVED'] } });
    } else if (status === 'INACTIVE') {
      andConditions.push({ status: { in: ['INACTIVE', 'SUSPENDED', 'REJECTED'] } });
    } else if (status === 'EXPIRING_SOON') {
      andConditions.push({
        subscriptions: {
          some: { status: 'ACTIVE', endDate: { gte: now, lte: in7Days } },
        },
      });
    } else {
      andConditions.push({ status });
    }
  }

  if (planId && planId !== 'ALL') {
    andConditions.push({
      subscriptions: {
        some: { planId, status: { in: ['ACTIVE', 'PAUSED'] } },
      },
    });
  }

  if (paymentStatus === 'UNPAID') {
    andConditions.push({
      invoices: {
        some: { status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] }, balanceDue: { gt: 0 } },
      },
    });
  } else if (paymentStatus === 'PAID') {
    andConditions.push({
      invoices: {
        none: { status: { in: ['PENDING', 'PARTIALLY_PAID', 'OVERDUE'] }, balanceDue: { gt: 0 } },
      },
    });
  }

  if (search) {
    const searchOr = [
      { name: { contains: search, mode: 'insensitive' } },
      { phone: { contains: search } },
      { customerCode: { contains: search, mode: 'insensitive' } },
    ];
    if (includeEmailSearch) {
      searchOr.push({ email: { contains: search, mode: 'insensitive' } });
    }
    andConditions.push({ OR: searchOr });
  }

  if (andConditions.length === 0) return {};
  if (andConditions.length === 1) return andConditions[0];
  return { AND: andConditions };
};

const buildSqlWhereClause = ({ search, status, planId, paymentStatus }, now = new Date()) => {
  const in7Days = new Date(now.getTime() + 7 * 86400000);
  const clauses = [Prisma.sql`TRUE`];

  if (status && status !== 'ALL') {
    if (status === 'ACTIVE' || status === 'APPROVED') {
      clauses.push(Prisma.sql`c."status"::text IN ('ACTIVE', 'APPROVED')`);
    } else if (status === 'INACTIVE') {
      clauses.push(Prisma.sql`c."status"::text IN ('INACTIVE', 'SUSPENDED', 'REJECTED')`);
    } else if (status === 'EXPIRING_SOON') {
      clauses.push(Prisma.sql`
        EXISTS (
          SELECT 1 FROM "Subscription" s_exp
          WHERE s_exp."customerId" = c."id"
            AND s_exp."status"::text = 'ACTIVE'
            AND s_exp."endDate" >= ${now}
            AND s_exp."endDate" <= ${in7Days}
        )
      `);
    } else {
      clauses.push(Prisma.sql`c."status"::text = ${status}`);
    }
  }

  if (planId && planId !== 'ALL') {
    clauses.push(Prisma.sql`
      EXISTS (
        SELECT 1 FROM "Subscription" s_plan
        WHERE s_plan."customerId" = c."id"
          AND s_plan."planId" = ${planId}
          AND s_plan."status"::text IN ('ACTIVE', 'PAUSED')
      )
    `);
  }

  if (paymentStatus === 'UNPAID') {
    clauses.push(Prisma.sql`
      EXISTS (
        SELECT 1 FROM "Invoice" i_unpaid
        WHERE i_unpaid."customerId" = c."id"
          AND i_unpaid."status"::text IN ('PENDING', 'PARTIALLY_PAID', 'OVERDUE')
          AND i_unpaid."balanceDue" > 0
      )
    `);
  } else if (paymentStatus === 'PAID') {
    clauses.push(Prisma.sql`
      NOT EXISTS (
        SELECT 1 FROM "Invoice" i_unpaid
        WHERE i_unpaid."customerId" = c."id"
          AND i_unpaid."status"::text IN ('PENDING', 'PARTIALLY_PAID', 'OVERDUE')
          AND i_unpaid."balanceDue" > 0
      )
    `);
  }

  if (search) {
    const likePattern = `%${escapeSqlLike(search)}%`;
    clauses.push(Prisma.sql`
      (
        c."name" ILIKE ${likePattern} ESCAPE '\\'
        OR c."phone" LIKE ${likePattern} ESCAPE '\\'
        OR c."customerCode" ILIKE ${likePattern} ESCAPE '\\'
        OR COALESCE(c."email", '') ILIKE ${likePattern} ESCAPE '\\'
      )
    `);
  }

  return Prisma.join(clauses, ' AND ');
};

const fetchComputedSortedPageIds = async (prismaClient, params, now) => {
  const whereSql = buildSqlWhereClause(params, now);

  if (params.sort.config.key === 'outstanding') {
    const rows = await prismaClient.$queryRaw(Prisma.sql`
      SELECT c."id"
      FROM "Customer" c
      LEFT JOIN (
        SELECT "customerId", COALESCE(SUM("balanceDue"), 0) AS pending_balance
        FROM "Invoice"
        WHERE "status"::text IN ('PENDING', 'PARTIALLY_PAID', 'OVERDUE')
          AND "balanceDue" > 0
        GROUP BY "customerId"
      ) bal ON bal."customerId" = c."id"
      WHERE ${whereSql}
      ORDER BY COALESCE(bal.pending_balance, 0) DESC, c."id" ASC
      LIMIT ${params.limit} OFFSET ${params.skip}
    `);
    return rows.map((r) => r.id);
  }

  // expiry_asc: earliest latest subscription endDate first; no-subscription last
  const rows = await prismaClient.$queryRaw(Prisma.sql`
    SELECT c."id"
    FROM "Customer" c
    LEFT JOIN LATERAL (
      SELECT s."endDate"
      FROM "Subscription" s
      WHERE s."customerId" = c."id"
      ORDER BY s."createdAt" DESC
      LIMIT 1
    ) latest_sub ON TRUE
    WHERE ${whereSql}
    ORDER BY latest_sub."endDate" ASC NULLS LAST, c."id" ASC
    LIMIT ${params.limit} OFFSET ${params.skip}
  `);
  return rows.map((r) => r.id);
};

export const buildDeterministicOrderBy = (sort) => {
  const primary = { [sort.config.field]: sort.direction };
  if (sort.config.field === 'id') {
    return [primary];
  }
  return [primary, { id: 'asc' }];
};

export const buildPaginationMeta = ({ total, page, limit }) => ({
  total,
  page,
  limit,
  totalPages: total === 0 ? 0 : Math.ceil(total / limit),
});

export const queryAdminCustomers = async (query = {}, prismaClient = prisma, now = new Date()) => {
  const params = parseAdminCustomerQuery(query);
  const where = buildCustomerWhere(params, now);
  const in7Days = new Date(now.getTime() + 7 * 86400000);

  let customersPromise;
  if (params.sort.config.type === 'computed') {
    customersPromise = (async () => {
      const pageIds = await fetchComputedSortedPageIds(prismaClient, params, now);
      if (!pageIds.length) return [];
      const rows = await prismaClient.customer.findMany({
        where: { id: { in: pageIds } },
        select: SAFE_ADMIN_CUSTOMER_SELECT,
      });
      const byId = new Map(rows.map((r) => [r.id, r]));
      return pageIds.map((id) => byId.get(id)).filter(Boolean);
    })();
  } else {
    customersPromise = prismaClient.customer.findMany({
      where,
      skip: params.skip,
      take: params.limit,
      orderBy: buildDeterministicOrderBy(params.sort),
      select: SAFE_ADMIN_CUSTOMER_SELECT,
    });
  }

  const [
    total,
    rawCustomers,
    totalCustomers,
    activeCount,
    pendingCount,
    inactiveCount,
    expiringSubCount,
  ] = await Promise.all([
    prismaClient.customer.count({ where }),
    customersPromise,
    prismaClient.customer.count(),
    countActiveCustomers(prismaClient),
    prismaClient.customer.count({ where: { status: 'PENDING_APPROVAL' } }),
    prismaClient.customer.count({ where: { status: { in: ['INACTIVE', 'SUSPENDED', 'REJECTED'] } } }),
    prismaClient.subscription.count({
      where: { status: 'ACTIVE', endDate: { gte: now, lte: in7Days } },
    }),
  ]);

  const pageIdsList = rawCustomers.map((c) => c.id);
  const { startOfMonthStr, endOfMonthStr } = getCurrentMonthBoundsStringsIST(now);

  const [monthlyAttendanceGroups, allTimeAttendanceGroups, paymentStatusGroups] = pageIdsList.length
    ? await Promise.all([
        prismaClient.attendance.groupBy({
          by: ['customerId'],
          where: {
            customerId: { in: pageIdsList },
            date: { gte: startOfMonthStr, lte: endOfMonthStr },
          },
          _count: { id: true },
        }),
        prismaClient.attendance.groupBy({
          by: ['customerId'],
          where: {
            customerId: { in: pageIdsList },
          },
          _count: { id: true },
        }),
        prismaClient.payment.groupBy({
          by: ['customerId', 'status'],
          where: {
            customerId: { in: pageIdsList },
            status: { in: ['VERIFIED', 'PENDING'] },
          },
          _sum: { amount: true },
        }),
      ])
    : [[], [], []];

  const tiffinsByCustomer = new Map(
    monthlyAttendanceGroups.map((g) => [g.customerId, Number(g._count?.id || 0)])
  );
  const allTimeMealsByCustomer = new Map(
    allTimeAttendanceGroups.map((g) => [g.customerId, Number(g._count?.id || 0)])
  );
  const verifiedPaidByCustomer = new Map();
  const pendingVerifyByCustomer = new Map();
  for (const g of paymentStatusGroups) {
    const amt = Number(g._sum?.amount || 0);
    if (g.status === 'VERIFIED') verifiedPaidByCustomer.set(g.customerId, amt);
    if (g.status === 'PENDING') pendingVerifyByCustomer.set(g.customerId, amt);
  }

  const customers = rawCustomers.map((c) => {
    const pendingBalance = (c.invoices || []).reduce(
      (sum, inv) => sum + Number(inv.balanceDue || 0),
      0
    );
    const hasOverdue = (c.invoices || []).some(
      (inv) =>
        Number(inv.balanceDue || 0) > 0 &&
        (inv.status === 'OVERDUE' || (inv.dueDate && new Date(inv.dueDate) < now))
    );
    const paymentStatus =
      pendingBalance <= 0 ? 'PAID' : hasOverdue ? 'OVERDUE' : 'PENDING';

    const billingMode = classifyCustomerBillingMode(c.subscriptions || []);
    const verifiedPaidAmount = verifiedPaidByCustomer.get(c.id) || 0;
    const allTimeMeals = allTimeMealsByCustomer.get(c.id) || 0;
    const availableBalance =
      billingMode === 'PAY_PER_MEAL'
        ? verifiedPaidAmount - allTimeMeals * 70
        : null;

    return {
      ...c,
      billingMode,
      availableBalance,
      pendingBalance,
      monthlyTiffinsUsed: tiffinsByCustomer.get(c.id) || 0,
      verifiedPaidAmount,
      pendingVerificationAmount: pendingVerifyByCustomer.get(c.id) || 0,
      paymentStatus,
    };
  });

  return {
    customers,
    summary: {
      totalCustomers,
      activeCustomers: activeCount,
      pendingApprovals: pendingCount,
      inactiveCustomers: inactiveCount,
      expiringSubscriptions: expiringSubCount,
    },
    pagination: buildPaginationMeta({ total, page: params.page, limit: params.limit }),
  };
};

export const queryStaffCustomers = async (query = {}, prismaClient = prisma, now = new Date()) => {
  const params = parseStaffCustomerQuery(query);
  const where = buildCustomerWhere(
    {
      search: params.search,
      status: params.status,
      planId: 'ALL',
      paymentStatus: 'ALL',
      includeEmailSearch: false,
    },
    now
  );

  const [total, customers] = await Promise.all([
    prismaClient.customer.count({ where }),
    prismaClient.customer.findMany({
      where,
      skip: params.skip,
      take: params.limit,
      orderBy: buildDeterministicOrderBy(params.sort),
      select: SAFE_STAFF_CUSTOMER_SELECT,
    }),
  ]);

  return {
    customers,
    pagination: buildPaginationMeta({ total, page: params.page, limit: params.limit }),
  };
};
