import path from 'path';
import { storageService } from '../integrations/storage.js';
import { errorResponse } from '../utils/response.js';

const ALLOWED_SECURE_BUCKETS = new Set([
  storageService.buckets.PAYMENT_SCREENSHOTS,
  storageService.buckets.CUSTOMER_PROFILES,
]);

const SIGNED_URL_EXPIRY_SECONDS = 600;

/**
 * GET /api/storage/secure-url?bucket=...&path=...
 * Issues a 600-second signed URL after strict bucket allowlist, path normalization,
 * and role/customer-prefix authorization.
 */
export const getSecureStorageUrl = async (req, res, next) => {
  try {
    const { bucket, path: filePath } = req.query;

    if (typeof bucket !== 'string' || typeof filePath !== 'string' || !bucket.trim() || !filePath.trim()) {
      return errorResponse(res, 'Bucket and path must be non-empty strings.', 400);
    }

    const cleanBucket = bucket.trim();
    if (!ALLOWED_SECURE_BUCKETS.has(cleanBucket)) {
      return errorResponse(res, 'Access to this storage bucket is forbidden.', 403);
    }

    const strippedPath = filePath.trim().replace(/^\/+/, '');
    const normalizedPath = path.posix.normalize(strippedPath);

    if (!normalizedPath || normalizedPath.includes('..') || normalizedPath.startsWith('.')) {
      return errorResponse(res, 'Invalid storage path.', 400);
    }

    const userRole = req.user?.role;
    const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(userRole);

    if (!isAdmin) {
      if (userRole !== 'CUSTOMER') {
        return errorResponse(res, 'Forbidden. Only Customer and Admin roles may access protected storage files.', 403);
      }
      const customerId = req.user?.customer?.id;
      if (!customerId || !normalizedPath.startsWith(`${customerId}/`)) {
        return errorResponse(res, 'Access denied. You can only access your own storage files.', 403);
      }
    }

    const signedUrl = await storageService.getSignedUrl(
      cleanBucket,
      normalizedPath,
      SIGNED_URL_EXPIRY_SECONDS
    );

    if (!signedUrl) {
      return errorResponse(res, 'Requested file was not found in storage.', 404);
    }

    return res.json({
      success: true,
      url: signedUrl,
      expiresIn: SIGNED_URL_EXPIRY_SECONDS,
    });
  } catch (error) {
    next(error);
  }
};
