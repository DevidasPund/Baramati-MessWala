import { errorResponse } from '../utils/response.js';

export const errorHandler = (err, req, res, next) => {
  if (process.env.NODE_ENV === 'development') {
    console.error('Unhandled Application Error:', err);
  } else {
    console.error('Unhandled Application Error:', err.message || 'Unknown error');
  }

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

  // Multer upload errors
  if (err.name === 'MulterError' || err.code === 'LIMIT_FILE_SIZE') {
    const multerMsg = err.code === 'LIMIT_FILE_SIZE'
      ? 'Uploaded file size exceeds the allowed limit (5MB).'
      : (err.message || 'File upload error.');
    return errorResponse(res, multerMsg, 400);
  }

  if (typeof err.message === 'string' && err.message.startsWith('Invalid file type')) {
    return errorResponse(res, err.message, 400);
  }

  if (typeof err.message === 'string' && err.message.startsWith('CORS Error')) {
    return errorResponse(res, 'Origin not permitted.', 403);
  }

  // Prisma database initialization / connectivity errors (return 503 instead of generic 500)
  const dbUnavailableCodes = new Set(['P1000', 'P1001', 'P1002', 'P1008', 'P1017', 'P2024']);
  if (err.name === 'PrismaClientInitializationError' || dbUnavailableCodes.has(err.code)) {
    return res.status(503).json({
      success: false,
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
      message: 'डेटाबेस सेवा तात्पुरती उपलब्ध नाही. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा. (Database service temporarily unavailable. Please try again shortly.)',
    });
  }

  // Prisma schema mismatch errors (e.g. pending column/table migration)
  if (err.code === 'P2021' || err.code === 'P2022') {
    console.error('[ErrorHandler] Prisma schema mismatch:', { code: err.code, meta: err.meta });
    return res.status(503).json({
      success: false,
      statusCode: 503,
      code: 'SERVICE_CONFIGURATION_ERROR',
      message:
        'डेटाबेस संरचना अद्यतन प्रलंबित आहे. कृपया थोड्या वेळाने प्रयत्न करा किंवा व्यवस्थापकाशी संपर्क साधा. (Database schema update pending. Please contact support.)',
    });
  }

  // Missing or invalid JWT configuration
  if (typeof err.message === 'string' && err.message.startsWith('FATAL SECURITY ERROR: JWT_SECRET')) {
    console.error('[ErrorHandler] JWT configuration missing or invalid.');
    return res.status(503).json({
      success: false,
      statusCode: 503,
      code: 'AUTH_SERVICE_MISCONFIGURED',
      message:
        'लॉगिन सेवा तात्पुरती उपलब्ध नाही. कृपया थोड्या वेळाने पुन्हा प्रयत्न करा. (Authentication service temporarily unavailable.)',
    });
  }

  const statusCode = err.statusCode || 500;
  const isProd = process.env.NODE_ENV === 'production';
  const message = isProd && statusCode >= 500
    ? 'Internal server error occurred. Please try again.'
    : (err.message || 'Internal server error occurred.');

  return errorResponse(
    res,
    message,
    statusCode,
    process.env.NODE_ENV === 'development' ? err.stack : null
  );
};
