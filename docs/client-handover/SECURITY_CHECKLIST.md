# MessMate — Security Checklist

- [x] `JWT_SECRET` >= 32 chars in production/staging; `HS256`-only signing & verification.
- [x] `?token=` query auth restricted to `GET` requests only.
- [x] Explicit CORS allowlist (no wildcard `*.vercel.app` unless `ALLOW_VERCEL_PREVIEWS=true`).
- [x] Private payment screenshots stored in private `payment-screenshots` bucket and served via 300s/600s signed URLs.
- [x] Magic-byte image validation (`JPEG`/`PNG`/`WebP`) and UUID filenames.
- [x] Customer approval blocked until admin-verified registration payment exists.
- [x] Audit log redacts passwords, tokens, secrets, PINs, and OTPs.
- [x] `seed.js` aborts automatically when `NODE_ENV=production` or targeting Supabase host.
