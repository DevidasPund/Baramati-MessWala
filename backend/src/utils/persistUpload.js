import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { storageService } from '../integrations/storage.js';
import { uploadDir, sanitizeUploadExtension, validateImageMagicBytes } from '../middleware/upload.js';

/**
 * Persists an uploaded Multer file (memory buffer or disk file) to Supabase Storage
 * with safe local fallback.
 *
 * For private files, returns `storage://<bucket>/<path>`.
 * For public files, returns the public Supabase URL.
 * When Supabase is not configured or falls back to disk, returns `/uploads/<filename>`.
 */
export const persistUpload = async (file, { bucket, folder = 'general', isPrivate = false } = {}) => {
  if (!file) return null;

  const ext = sanitizeUploadExtension(file.originalname);
  const safeFilename = file.filename || `${crypto.randomUUID()}${ext}`;
  const cleanFolder = String(folder || 'general').replace(/^\/+|\/+$/g, '');
  const storagePath = `${cleanFolder}/${safeFilename}`;

  let fileBuffer = file.buffer;
  if (!fileBuffer && file.path && fs.existsSync(file.path)) {
    fileBuffer = fs.readFileSync(file.path);
  }

  if (!fileBuffer) {
    throw Object.assign(new Error('Uploaded file buffer is empty.'), { statusCode: 400 });
  }

  const detected = validateImageMagicBytes(fileBuffer);
  if (!detected) {
    throw Object.assign(
      new Error('Invalid image file content. Only genuine JPEG, PNG, and WebP images are allowed.'),
      { statusCode: 400 }
    );
  }

  const writeLocalFallback = () => {
    fs.mkdirSync(uploadDir, { recursive: true });
    const localDest = path.join(uploadDir, safeFilename);
    if (!fs.existsSync(localDest)) {
      fs.writeFileSync(localDest, fileBuffer);
    }
    return `/uploads/${safeFilename}`;
  };

  if (!storageService.isConfigured || !bucket) {
    return writeLocalFallback();
  }

  try {
    const uploadResult = await storageService.uploadFile({
      bucket,
      filePath: storagePath,
      fileBuffer,
      mimeType: detected.mimeType,
    });

    if (file.path && fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }

    if (uploadResult?.storageType === 'SUPABASE') {
      if (isPrivate) {
        return `storage://${bucket}/${storagePath}`;
      }
      return uploadResult.url;
    }

    // If storageService fell back to disk, clean up its scoped file and use /uploads/<filename>
    if (uploadResult?.path) {
      const scopedLocal = path.resolve(storageService.getLocalUploadRoot(), bucket, uploadResult.path);
      if (fs.existsSync(scopedLocal)) {
        fs.unlinkSync(scopedLocal);
      }
    }
    return writeLocalFallback();
  } catch (err) {
    console.error('[persistUpload] Storage upload failed, using local fallback:', err.message);
    return writeLocalFallback();
  }
};
