import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import multer from 'multer';
import { storageService } from '../integrations/storage.js';

export const uploadDir = fs.existsSync(path.resolve(process.cwd(), 'uploads'))
  ? path.resolve(process.cwd(), 'uploads')
  : fs.existsSync(path.resolve(process.cwd(), '../uploads'))
  ? path.resolve(process.cwd(), '../uploads')
  : path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

export const sanitizeUploadExtension = (originalname = '') => {
  const ext = path.extname(String(originalname)).toLowerCase();
  return ALLOWED_EXTENSIONS.has(ext) ? ext : '.jpg';
};

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB max
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/jpg']);

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  const mime = String(file?.mimetype || '').toLowerCase();
  const ext = path.extname(String(file?.originalname || '')).toLowerCase();
  const validMime = ALLOWED_MIME_TYPES.has(mime);
  const validExt = !ext || ALLOWED_EXTENSIONS.has(ext);

  if (validMime && validExt) {
    cb(null, true);
  } else {
    const err = new Error('Invalid file type. Only JPEG, PNG, and WebP images are allowed.');
    err.statusCode = 400;
    cb(err);
  }
};

export const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE_BYTES },
  fileFilter,
});

/**
 * Inspects file magic bytes to verify genuine image content regardless of client-supplied MIME header.
 * Returns canonical { mimeType, ext } or null if invalid.
 */
export const validateImageMagicBytes = (buffer) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }

  return null;
};

/**
 * Validates an uploaded image buffer and persists it to the target storage bucket
 * with an unpredictable UUID filename.
 */
export const uploadImageToStorage = async ({ file, bucket, pathPrefix }) => {
  if (!file || !file.buffer) {
    const err = new Error('No file buffer provided.');
    err.statusCode = 400;
    throw err;
  }

  if (file.size > MAX_FILE_SIZE_BYTES || file.buffer.length > MAX_FILE_SIZE_BYTES) {
    const err = new Error('File size exceeds the 5 MB limit.');
    err.statusCode = 400;
    throw err;
  }

  const detected = validateImageMagicBytes(file.buffer);
  if (!detected) {
    const err = new Error('Invalid image file content. Only genuine JPEG, PNG, and WebP images are allowed.');
    err.statusCode = 400;
    throw err;
  }

  const cleanPrefix = String(pathPrefix || 'general').replace(/^\/+|\/+$/g, '');
  const filename = `${crypto.randomUUID()}.${detected.ext}`;
  const filePath = `${cleanPrefix}/${filename}`;

  return storageService.uploadFile({
    bucket,
    filePath,
    fileBuffer: file.buffer,
    mimeType: detected.mimeType,
  });
};
