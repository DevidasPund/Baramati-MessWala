import { verifyToken } from '../utils/tokens.js';
import prisma from '../config/db.js';
import { errorResponse } from '../utils/response.js';

export const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : null;
    // Query-string tokens are accepted only for GET requests (e.g. protected image URLs).
    const queryToken = req.method === 'GET' && typeof req.query.token === 'string'
      ? req.query.token
      : null;
    const token = bearerToken || queryToken;

    if (!token) return errorResponse(res, 'Authentication required.', 401);
    const decoded = verifyToken(token);
    if (!decoded || !decoded.userId) return errorResponse(res, 'Invalid or expired authentication token.', 401);

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      include: { customer: true, staff: true },
    });
    if (!user || !user.isActive) return errorResponse(res, 'User account is inactive or not found.', 401);

    req.user = user;
    return next();
  } catch (error) {
    console.error('Auth Middleware Error:', error.message);
    return errorResponse(res, 'Authentication failed.', 401);
  }
};

export const authorize = (allowedRoles = []) => (req, res, next) => {
  if (!req.user) return errorResponse(res, 'Unauthorized. Please login.', 401);
  if (req.user.role === 'SUPER_ADMIN' || allowedRoles.includes(req.user.role)) return next();
  return errorResponse(res, 'Forbidden. Insufficient permissions.', 403);
};

export const verifyCustomerOwnership = (req, res, next) => {
  if (['SUPER_ADMIN', 'ADMIN'].includes(req.user.role)) return next();
  if (req.user.role === 'CUSTOMER') {
    const targetCustomerId = req.params.customerId || req.params.id || req.query.customerId || req.body.customerId;
    if (targetCustomerId && req.user.customer?.id !== targetCustomerId) {
      return errorResponse(res, 'Access denied. You can only access your own customer records.', 403);
    }
    req.customer = req.user.customer;
    return next();
  }
  return errorResponse(res, 'Unauthorized access.', 403);
};
