import { errorResponse } from '../utils/response.js';

export const errorHandler = (err, req, res, next) => {
  console.error('Unhandled Application Error:', err);

  // Prisma unique constraint violation (P2002)
  if (err.code === 'P2002') {
    const targets = Array.isArray(err.meta?.target) ? err.meta.target : [err.meta?.target].filter(Boolean);
    const targetStr = targets.join(', ').toLowerCase();
    
    let friendlyMessage = `A record with this ${targets.join(', ') || 'field'} already exists.`;
    if (targetStr.includes('phone')) {
      friendlyMessage = 'या मोबाइल नंबरवर आधीच खाते अस्तित्वात आहे. (An account with this phone number already exists.)';
    } else if (targetStr.includes('email')) {
      friendlyMessage = 'या ईमेल पत्त्यावर आधीच खाते अस्तित्वात आहे. (An account with this email already exists.)';
    } else if (targetStr.includes('customercode')) {
      friendlyMessage = 'हा ग्राहक कोड आधीच वापरात आहे. कृपया पुन्हा प्रयत्न करा. (A record with this customer code already exists. Please retry.)';
    }
    
    return errorResponse(res, friendlyMessage, 409);
  }

  // Prisma record not found (P2025)
  if (err.code === 'P2025') {
    return errorResponse(res, 'Requested record was not found.', 404);
  }

  if (err.name === 'MulterError') return errorResponse(res, 'Invalid file upload or file size exceeds the 5MB limit.', 400);
  if (String(err.message || '').startsWith('CORS Error')) return errorResponse(res, 'Origin not permitted.', 403);

  // Multer file size error
  if (err.code === 'LIMIT_FILE_SIZE') {
    return errorResponse(res, 'Uploaded file size exceeds the allowed limit (5MB).', 400);
  }

  const statusCode = err.statusCode || 500;
  const production = process.env.NODE_ENV === 'production';
  const message = production && statusCode >= 500 ? 'Internal server error occurred. Please try again.' : (err.message || 'Internal server error occurred.');
  return errorResponse(res, message, statusCode, production ? null : err.stack);
};
