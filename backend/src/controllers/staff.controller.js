import bcrypt from 'bcryptjs';
import prisma from '../config/db.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { logAudit } from '../middleware/auditLogger.js';
import { getTodayIST } from '../utils/timezone.js';
import { ensureBcryptHash, validatePasswordPolicy } from '../utils/passwordPolicy.js';
import {
  queryStaffCustomers,
  CustomerQueryValidationError,
} from '../services/customerSearchService.js';
import { logTimingEvent } from '../utils/timing.js';

export const getStaffMembers = async (req, res, next) => {
  try {
    const staff = await prisma.staff.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, email: true, isActive: true, role: true, lastLogin: true } },
      },
    });
    return successResponse(res, 'Staff members fetched', { staff });
  } catch (error) {
    next(error);
  }
};

export const createStaff = async (req, res, next) => {
  try {
    const { name, phone, email, password, designation, permissions, role = 'STAFF' } = req.body;

    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.toLowerCase().trim() : '';
    const cleanPhone = typeof phone === 'string' ? phone.trim() : '';

    if (!cleanName || !cleanPhone || !cleanEmail || typeof password !== 'string' || !password.trim()) {
      return errorResponse(res, 'Name, phone, email, and password are required', 400);
    }

    const existingUser = await prisma.user.findUnique({ where: { email: cleanEmail } });
    if (existingUser) {
      return errorResponse(res, 'A user with this email already exists', 409);
    }

    const existingPhone = await prisma.staff.findUnique({ where: { phone: cleanPhone } });
    if (existingPhone) {
      return errorResponse(res, 'A staff member with this phone number already exists', 409);
    }

    const policyCheck = validatePasswordPolicy(password, { phone: cleanPhone, email: cleanEmail });
    if (!policyCheck.isValid) {
      return errorResponse(res, policyCheck.message, 400);
    }

    const count = await prisma.staff.count();
    const staffCode = `STAFF-${String(count + 1).padStart(3, '0')}`;
    const passwordHash = await ensureBcryptHash(password.trim(), 10);

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: cleanEmail,
          passwordHash,
          role: role === 'ADMIN' ? 'ADMIN' : 'STAFF',
          isActive: true,
          mustChangePassword: true,
        },
      });

      const staff = await tx.staff.create({
        data: {
          userId: user.id,
          staffCode,
          name: cleanName,
          phone: cleanPhone,
          email: cleanEmail,
          designation: designation || 'Staff Member',
          role: role === 'ADMIN' ? 'ADMIN' : 'STAFF',
          permissions: permissions || ['scan_attendance', 'view_menu', 'customer_search'],
        },
      });

      return { user, staff };
    }, { maxWait: 15000, timeout: 35000 });

    await logAudit(req.user.id, 'CREATE_STAFF', 'Staff', result.staff.id, { staffCode }, req);

    return successResponse(res, 'Staff member added successfully', result, 201);
  } catch (error) {
    next(error);
  }
};

export const updateStaff = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { name, phone, designation, permissions, isActive } = req.body;

    if (isActive !== undefined && typeof isActive !== 'boolean') {
      return errorResponse(res, 'isActive must be a boolean', 400);
    }

    const existing = await prisma.staff.findUnique({ where: { id }, include: { user: true } });
    if (!existing) {
      return errorResponse(res, 'Staff member not found', 404);
    }

    const result = await prisma.$transaction(async (tx) => {
      const updatedStaff = await tx.staff.update({
        where: { id },
        data: {
          ...(typeof name === 'string' && name.trim() && { name: name.trim() }),
          ...(typeof phone === 'string' && phone.trim() && { phone: phone.trim() }),
          ...(typeof designation === 'string' && designation.trim() && { designation: designation.trim() }),
          ...(Array.isArray(permissions) && { permissions }),
          ...(isActive !== undefined && { isActive }),
        },
      });

      if (isActive !== undefined) {
        await tx.user.update({
          where: { id: existing.userId },
          data: { isActive },
        });
      }

      return updatedStaff;
    }, { maxWait: 15000, timeout: 35000 });

    await logAudit(req.user.id, 'UPDATE_STAFF', 'Staff', id, req.body, req);

    return successResponse(res, 'Staff updated successfully', { staff: result });
  } catch (error) {
    next(error);
  }
};

// Staff Dashboard Metrics (Restricted view for Staff, IST-aware)
export const getStaffDashboard = async (req, res, next) => {
  const handlerStartHr = performance.now();
  logTimingEvent('staff_dashboard_start', { reqId: req.requestId });
  try {
    const todayStr = getTodayIST();

    const [todayTotal, breakfast, lunch, dinner, totalActiveCustomers] = await Promise.all([
      prisma.attendance.count({ where: { date: todayStr } }),
      prisma.attendance.count({ where: { date: todayStr, mealType: 'BREAKFAST' } }),
      prisma.attendance.count({ where: { date: todayStr, mealType: 'LUNCH' } }),
      prisma.attendance.count({ where: { date: todayStr, mealType: 'DINNER' } }),
      prisma.customer.count({ where: { status: { in: ['ACTIVE', 'APPROVED'] } } }),
    ]);

    const recentScans = await prisma.attendance.findMany({
      where: { date: todayStr },
      take: 10,
      orderBy: { scanTime: 'desc' },
      include: {
        customer: { select: { name: true, customerCode: true } },
      },
    });

    logTimingEvent('staff_dashboard_complete', {
      reqId: req.requestId,
      durationMs: Math.round(performance.now() - handlerStartHr),
    });

    return successResponse(res, 'Staff dashboard stats', {
      todayAttendance: {
        total: todayTotal,
        breakfast,
        lunch,
        dinner,
      },
      totalActiveCustomers,
      recentScans,
    });
  } catch (error) {
    next(error);
  }
};

// Safe Customer Directory Search for Staff (No billing/PIN/CRUD exposure)
export const searchCustomersForStaff = async (req, res, next) => {
  try {
    const result = await queryStaffCustomers(req.query, prisma);
    return successResponse(res, 'Customers fetched', result);
  } catch (error) {
    if (error instanceof CustomerQueryValidationError) {
      return errorResponse(res, error.message, error.statusCode, { code: error.code });
    }
    next(error);
  }
};
