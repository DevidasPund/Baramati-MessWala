import path from 'path';
import prisma from '../config/db.js';
import { storageService } from '../integrations/storage.js';
import { errorResponse } from '../utils/response.js';

const ALLOWED_SECURE_BUCKETS = new Set([
  storageService.buckets.PAYMENT_SCREENSHOTS,
  storageService.buckets.CUSTOMER_PROFILES,
]);

const SIGNED_URL_EXPIRY_SECONDS = 180; // 3 minutes

/**
 * Validates that a storage object path is relative, normalized, and free of traversal sequences.
 */
export const isSafeStoragePath = (rawPath) => {
  if (!rawPath || typeof rawPath !== 'string') return false;
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed.length > 512) return false;
  if (trimmed.includes('\0') || trimmed.includes('\\')) return false;
  if (trimmed.startsWith('/') || /^https?:\/\//i.test(trimmed)) return false;

  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return false;
  }

  if (decoded.includes('..') || decoded.includes('\\') || decoded.startsWith('/')) {
    return false;
  }

  const normalized = path.posix.normalize(decoded);
  if (normalized.startsWith('..') || normalized.startsWith('/') || normalized !== decoded) {
    return false;
  }

  return true;
};

/**
 * GET /api/storage/secure-url?bucket=...&path=...
 * Issues a short-lived signed URL only after strict bucket allowlist, path validation,
 * role authorization, and database ownership verification.
 */
export const getSecureStorageUrl = async (req, res, next) => {
  try {
    const { bucket, path: filePath } = req.query;

    if (!bucket || !filePath || typeof bucket !== 'string' || typeof filePath !== 'string') {
      return errorResponse(res, 'Bucket and path are required.', 400);
    }

    const cleanBucket = bucket.trim();
    const cleanPath = filePath.trim();

    if (!isSafeStoragePath(cleanPath)) {
      return errorResponse(res, 'Invalid storage path.', 400);
    }

    if (!ALLOWED_SECURE_BUCKETS.has(cleanBucket)) {
      return errorResponse(res, 'Access to this storage bucket is forbidden.', 403);
    }

    const userRole = req.user?.role;
    const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(userRole);

    if (!isAdmin && userRole !== 'CUSTOMER') {
      return errorResponse(res, 'Forbidden. You do not have permission to access private storage assets.', 403);
    }

    if (userRole === 'CUSTOMER') {
      const customerId = req.user?.customer?.id;
      if (!customerId) {
        return errorResponse(res, 'Customer profile not found.', 403);
      }

      if (cleanBucket === storageService.buckets.PAYMENT_SCREENSHOTS) {
        const expectedSecurePath = `path=${encodeURIComponent(cleanPath)}`;
        const matchingPayment = await prisma.payment.findFirst({
          where: {
            OR: [
              { screenshotUrl: cleanPath },
              { screenshotUrl: { contains: expectedSecurePath } },
              { screenshotUrl: { endsWith: `/${cleanPath}` } },
            ],
          },
          select: { id: true, customerId: true },
        });

        if (!matchingPayment || matchingPayment.customerId !== customerId) {
          return errorResponse(res, 'Access denied. You can only access your own payment screenshots.', 403);
        }
      } else if (cleanBucket === storageService.buckets.CUSTOMER_PROFILES) {
        if (!cleanPath.startsWith(`customers/${customerId}/`)) {
          return errorResponse(res, 'Access denied. You can only access your own profile assets.', 403);
        }
      }
    }

    const signedUrl = await storageService.getSignedUrl(
      cleanBucket,
      cleanPath,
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
