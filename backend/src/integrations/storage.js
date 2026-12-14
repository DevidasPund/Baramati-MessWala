import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';

class StorageService {
  constructor() {
    this.supabaseUrl = process.env.SUPABASE_URL;
    this.serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    this.isConfigured = Boolean(this.supabaseUrl && this.serviceRoleKey);

    if (this.isConfigured) {
      this.client = createClient(this.supabaseUrl, this.serviceRoleKey, {
        auth: { persistSession: false },
      });
      console.log('[Storage Service] Supabase Storage client initialized with service role key.');
    } else {
      console.log('[Storage Service] Supabase Storage service role key not provided; using local storage fallback in uploads/.');
    }

    this.buckets = {
      CUSTOMER_PROFILES: 'customer-profiles',
      FOOD_IMAGES: 'food-images',
      PAYMENT_SCREENSHOTS: 'payment-screenshots',
      BUSINESS_ASSETS: 'business-assets',
      DATABASE_BACKUPS: 'database-backups',
    };

    this.privateBuckets = new Set([
      this.buckets.CUSTOMER_PROFILES,
      this.buckets.PAYMENT_SCREENSHOTS,
      this.buckets.DATABASE_BACKUPS,
    ]);
  }

  getLocalUploadRoot() {
    return path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
  }

  // Create required buckets with appropriate privacy policies
  async initBuckets() {
    if (!this.isConfigured || !this.client) return;

    const bucketConfigs = [
      { id: this.buckets.CUSTOMER_PROFILES, public: false, allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'] },
      { id: this.buckets.FOOD_IMAGES, public: true, allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'] },
      { id: this.buckets.PAYMENT_SCREENSHOTS, public: false, allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] },
      { id: this.buckets.BUSINESS_ASSETS, public: true, allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'] },
      { id: this.buckets.DATABASE_BACKUPS, public: false, allowedMimeTypes: ['application/json', 'application/octet-stream'] },
    ];

    for (const b of bucketConfigs) {
      try {
        const { data: existing } = await this.client.storage.getBucket(b.id);
        if (!existing) {
          const { error } = await this.client.storage.createBucket(b.id, {
            public: b.public,
            fileSizeLimit: 5242880, // 5MB
            allowedMimeTypes: b.allowedMimeTypes,
          });
          if (error) {
            console.warn(`[Storage Service] Note creating bucket ${b.id}:`, error.message);
          } else {
            console.log(`[Storage Service] Bucket created: ${b.id} (Public: ${b.public})`);
          }
        }
      } catch (err) {
        console.warn(`[Storage Service] Bucket check error for ${b.id}:`, err.message);
      }
    }
  }

  // Upload file buffer to Supabase Storage with safe local dev fallback
  async uploadFile({ bucket, filePath, fileBuffer, mimeType }) {
    const isPrivateBucket = this.privateBuckets.has(bucket);

    if (this.isConfigured && this.client) {
      try {
        const { error } = await this.client.storage
          .from(bucket)
          .upload(filePath, fileBuffer, {
            contentType: mimeType,
            upsert: false,
          });

        if (error) throw error;

        if (!isPrivateBucket) {
          const { data: pubData } = this.client.storage.from(bucket).getPublicUrl(filePath);
          return {
            storageType: 'SUPABASE',
            url: pubData.publicUrl,
            bucket,
            path: filePath,
          };
        }

        return {
          storageType: 'SUPABASE',
          bucket,
          path: filePath,
          url: `/api/storage/secure-url?bucket=${encodeURIComponent(bucket)}&path=${encodeURIComponent(filePath)}`,
        };
      } catch (uploadError) {
        if (process.env.NODE_ENV === 'production') {
          throw new Error(`Storage upload failed in production: ${uploadError.message}`);
        }
        console.error('[Storage Service] Supabase upload failed in non-production, falling back to local disk:', uploadError.message);
      }
    } else if (process.env.NODE_ENV === 'production') {
      throw new Error('Supabase Storage must be configured in production.');
    }

    // Local disk fallback (non-production only)
    const uploadDir = this.getLocalUploadRoot();
    const destination = path.resolve(uploadDir, bucket, filePath);
    const bucketRoot = path.resolve(uploadDir, bucket);
    if (!destination.startsWith(bucketRoot + path.sep)) {
      throw new Error('Invalid local storage destination path.');
    }

    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, fileBuffer);

    return {
      storageType: 'LOCAL',
      bucket,
      path: filePath,
      url: isPrivateBucket
        ? `/api/storage/secure-url?bucket=${encodeURIComponent(bucket)}&path=${encodeURIComponent(filePath)}`
        : `/uploads/${bucket}/${filePath}`,
    };
  }

  // Generate temporary signed URL for private assets (short-lived, default 180s)
  async getSignedUrl(bucket, filePath, expiresIn = 180) {
    if (this.isConfigured && this.client) {
      try {
        const { data, error } = await this.client.storage
          .from(bucket)
          .createSignedUrl(filePath, expiresIn);

        if (error || !data?.signedUrl) {
          return null;
        }
        return data.signedUrl;
      } catch (err) {
        console.error('[Storage Service] Failed to create signed URL:', err.message);
        return null;
      }
    }

    if (process.env.NODE_ENV === 'production') {
      return null;
    }

    // Local dev/test fallback: verify file actually exists on disk before returning URL
    const uploadDir = this.getLocalUploadRoot();
    const scopedPath = path.resolve(uploadDir, bucket, filePath);
    const bucketRoot = path.resolve(uploadDir, bucket);
    if (scopedPath.startsWith(bucketRoot + path.sep) && fs.existsSync(scopedPath)) {
      return `/uploads/${bucket}/${filePath}`;
    }

    const legacyPath = path.resolve(uploadDir, path.basename(filePath));
    if (legacyPath.startsWith(uploadDir + path.sep) && fs.existsSync(legacyPath)) {
      return `/uploads/${path.basename(filePath)}`;
    }

    return null;
  }

  /**
   * List stored objects inside a Supabase bucket folder cleanly.
   */
  async listFiles(bucket, prefix = '') {
    if (!this.isConfigured || !this.client) return [];
    try {
      const { data, error } = await this.client.storage
        .from(bucket)
        .list(prefix, { limit: 100, sortBy: { column: 'created_at', order: 'desc' } });
      if (error) {
        console.warn('[Storage Service] Failed to list files:', error.message);
        return [];
      }
      return Array.isArray(data) ? data : [];
    } catch (err) {
      console.warn('[Storage Service] listFiles exception:', err.message);
      return [];
    }
  }

  /**
   * Remove old objects from a Supabase bucket cleanly.
   */
  async removeFiles(bucket, paths = []) {
    if (!this.isConfigured || !this.client || !Array.isArray(paths) || paths.length === 0) {
      return { removed: 0 };
    }
    try {
      const { error } = await this.client.storage.from(bucket).remove(paths);
      if (error) {
        console.warn('[Storage Service] Failed to remove files:', error.message);
        return { removed: 0, error: error.message };
      }
      return { removed: paths.length };
    } catch (err) {
      console.warn('[Storage Service] removeFiles exception:', err.message);
      return { removed: 0, error: err.message };
    }
  }
}

export const storageService = new StorageService();
export default storageService;
