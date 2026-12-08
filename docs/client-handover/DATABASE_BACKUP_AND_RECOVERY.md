# MessMate — Database Backup & Recovery

- **Automated Backups:** `backend/src/utils/backupService.js` generates JSON snapshots and uploads them to the private `database-backups` Supabase Storage bucket.
- **Manual Backup:** Run `pg_dump` against `DIRECT_URL` before any schema migration or major data change.
- **Migrations:** Production schema changes must only use `npx prisma migrate deploy` (never `prisma migrate reset` or `prisma db push --force-reset`).
