# MessMate — Storage Migration Report

**Project:** MessMate — Baramati Messwala  
**Date:** 2026-12-06  

---

## 1. Bucket Architecture

| Bucket Name | Visibility | Contents | Access Mechanism |
| :--- | :--- | :--- | :--- |
| `payment-screenshots` | **Private** | Customer UPI payment receipts | `/api/storage/secure-url` (180s signed URL after role + DB ownership check) |
| `customer-profiles` | **Private** | Customer profile assets | `/api/storage/secure-url` (180s signed URL after role + prefix check) |
| `database-backups` | **Private** | Nightly JSON backups (`backupService.js`) | Backend service-role only (explicitly blocked from `/api/storage/secure-url`) |
| `food-images` | **Public** | Daily menu photos (`menu.controller.js`) | Public Supabase Storage CDN URL |
| `business-assets` | **Public** | Business UPI QR image (`settings.controller.js`) | Public Supabase Storage CDN URL |

---

## 2. Upload Validation & Path Hardening

- **Memory Buffer Ingestion:** `multer.memoryStorage()` with 5 MB limit (`backend/src/middleware/upload.js`).
- **Magic-Byte Verification:** `validateImageMagicBytes()` validates binary file headers (JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, WebP `RIFF....WEBP`) rather than trusting client `Content-Type`.
- **Unpredictable Filenames:** `crypto.randomUUID()` replaces timestamp-based filenames.
- **No Production Disk Fallback:** In `NODE_ENV=production`, `StorageService.uploadFile()` throws on Supabase failure instead of falling back to ephemeral Render disk.

---

## 3. Legacy `/uploads` Inventory

- Local `uploads/` and `backend/uploads/` directories were inspected prior to migration:
  - `uploads/.gitkeep` (0 bytes, tracked placeholder)
  - `backend/uploads/` contained **0** uploaded files.
- No local disk files required migration or deletion.
