import { getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { verifyToken } from '../utils/tokens.js';
import prisma from '../config/db.js';
import { firestoreDb, isFirebaseInitialized } from '../config/firebase.js';
import { errorResponse } from '../utils/response.js';
import {
  buildLegacyUserSelect,
  withUserMustChangePasswordFallback,
} from '../utils/userSchemaCompat.js';

const loadTrustedUserById = async (userId) => {
  if (process.env.DB_DRIVER === 'firestore' && isFirebaseInitialized && firestoreDb) {
    const userSnap = await firestoreDb.collection('users').doc(String(userId)).get();
    if (!userSnap.exists) return null;
    const userData = { id: userSnap.id, ...userSnap.data() };
    if (userData.role === 'CUSTOMER') {
      const custSnap = await firestoreDb.collection('customers').where('userId', '==', userSnap.id).limit(1).get();
      userData.customer = custSnap.empty ? null : { id: custSnap.docs[0].id, ...custSnap.docs[0].data() };
    } else if (userData.role === 'STAFF') {
      const staffSnap = await firestoreDb.collection('staff').where('userId', '==', userSnap.id).limit(1).get();
      userData.staff = staffSnap.empty ? null : { id: staffSnap.docs[0].id, ...staffSnap.docs[0].data() };
    }
    return userData;
  }

  return withUserMustChangePasswordFallback(
    () =>
      prisma.user.findUnique({
        where: { id: userId },
        include: {
          customer: true,
          staff: true,
        },
      }),
    () =>
      prisma.user.findUnique({
        where: { id: userId },
        select: buildLegacyUserSelect(),
      })
  );
};

export const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken = (authHeader && authHeader.startsWith('Bearer '))
      ? authHeader.split(' ')[1].trim()
      : null;
    const queryToken = (req.method === 'GET' && typeof req.query?.token === 'string' && req.query.token.trim())
      ? req.query.token.trim()
      : null;
    const token = bearerToken || queryToken;

    if (!token) {
      return errorResponse(res, 'Authentication required. Bearer token must be provided in Authorization header.', 401);
    }
    const decoded = verifyToken(token);
    let resolvedUserId = decoded?.userId || null;

    if (!resolvedUserId && (isFirebaseInitialized || process.env.FIREBASE_AUTH_EMULATOR_HOST) && getApps().length > 0) {
      try {
        const firebaseDecoded = await getAuth(getApps()[0]).verifyIdToken(token);
        resolvedUserId = firebaseDecoded?.uid || null;
      } catch {
        resolvedUserId = null;
      }
    }

    if (!resolvedUserId) {
      return errorResponse(res, 'Invalid or expired authentication token.', 401);
    }

    const user = await loadTrustedUserById(resolvedUserId);

    if (!user || !user.isActive) {
      return errorResponse(res, 'User account is inactive or not found.', 401);
    }

    const requiresPasswordChange = Boolean(
      user.mustChangePassword || user.customer?.mustChangePassword
    );
    const normalizedPath = `${req.baseUrl || ''}${req.path || ''}`.replace(/\/+$/, '') || '/';
    const method = (req.method || 'GET').toUpperCase();
    const isPasswordChangeExempt =
      (method === 'GET' && normalizedPath === '/api/auth/me') ||
      (method === 'POST' && normalizedPath === '/api/auth/change-password') ||
      (method === 'POST' && normalizedPath === '/api/auth/logout');

    if (requiresPasswordChange && !isPasswordChangeExempt) {
      return res.status(403).json({
        success: false,
        code: 'PASSWORD_CHANGE_REQUIRED',
        mustChangePassword: true,
        message:
          'सुरक्षिततेसाठी पुढे जाण्यापूर्वी कृपया आपला पासवर्ड बदला. (Password change required before accessing this resource.)',
      });
    }

    req.user = user;
    next();
  } catch (error) {
    console.error('Auth Middleware Error:', error.message);
    return errorResponse(res, 'Authentication failed.', 401);
  }
};

export const authorize = (allowedRoles = []) => {
  return (req, res, next) => {
    if (!req.user) {
      return errorResponse(res, 'Unauthorized. Please login.', 401);
    }

    // SUPER_ADMIN has access to everything
    if (req.user.role === 'SUPER_ADMIN') {
      return next();
    }

    if (!allowedRoles.includes(req.user.role)) {
      return errorResponse(res, `Forbidden. Role '${req.user.role}' lacks permission for this action.`, 403);
    }

    next();
  };
};

// Customer Ownership Verification: prevents ID tampering in URL
export const verifyCustomerOwnership = (req, res, next) => {
  if (['SUPER_ADMIN', 'ADMIN'].includes(req.user.role)) {
    return next(); // Owner / Admin can manage any customer
  }

  if (req.user.role === 'CUSTOMER') {
    const targetCustomerId = req.params.customerId || req.params.id || req.query.customerId || req.body.customerId;
    if (targetCustomerId && req.user.customer?.id !== targetCustomerId) {
      return errorResponse(res, 'Access denied. You can only access your own customer records.', 403);
    }
    // Always attach customer object to request
    req.customer = req.user.customer;
    return next();
  }

  return errorResponse(res, 'Unauthorized access. Only Owner and Customer roles are permitted.', 403);
};
