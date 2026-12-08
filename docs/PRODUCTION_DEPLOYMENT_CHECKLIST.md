# MessMate — Production Deployment Checklist

1. **Git Consolidation (Pending Approval):** Merge `hardening/production-verification` (`c21121f`) into target deployment branch so all P0/P1 backend, QR, 2-plan, and 12-report fixes are unified.
2. **Pre-Migration Backup:** Run `pg_dump` against Supabase `DIRECT_URL` and verify file integrity (`>= 1 KB`, valid PostgreSQL dump header).
3. **Database Migrations:** Run `npx prisma migrate status` and `npx prisma migrate deploy` (never `migrate reset` or `db push --force-reset`).
4. **Secret Rotation:** Rotate `JWT_SECRET` (>= 32 chars), Supabase keys (if shared locally), and `DATABASE_URL` password at cutover; set all `sync: false` secrets in Render/Vercel/Firebase Secret Manager.
5. **Firebase Cloud Functions Packaging (If Deploying to Firebase):** Package `backend/src` inside `functions/`, disable unrestricted `cors: true` on `onRequest`, and deploy dedicated `onSchedule` (`Asia/Kolkata`) cron handlers.
6. **Emulator & Smoke Verification:** Run Firebase Emulator security rule tests, verify `/api/health`, login, 2 subscription plans (`₹1,800` & `₹3,500`), private signed URLs, and CORS.
