# MessMate – Master Database Cleanup Report

**Date:** 2026-12-11 (IST)  
**Branch:** `upgrade-v2`  
**ORM:** Prisma (`^6.4.0`, 20 PostgreSQL models preserved)

---

## Executive Summary
| Target Database | Status | Summary |
| :--- | :--- | :--- |
| **Local PostgreSQL (`messmate_staging` @ `127.0.0.1:5433`)** | **COMPLETED** | Verified pre-cleanup `pg_dump` + isolated restore, deleted 6 dummy `User`s, 4 `Customer`s, 4 `Subscription`s, 1 `Invoice`, 1 `InvoiceItem`, 210 `AuditLog`s, and legacy `MVR-01` plan inside a transaction. Preserved `SUPER_ADMIN`, `BusinessSettings`, and the 2 official plans (`₹1,800` & `₹3,500`). |
| **Supabase PostgreSQL (`kaiimhojwfgefbkiwzkm.supabase.co`)** | **BLOCKED (Auth Failed)** | Local `backend/.env` lacks valid live Supabase PostgreSQL credentials (`Authentication failed against database server`). Zero Supabase data was modified or deleted. |

See also:
- [LOCAL_DATABASE_CLEANUP_REPORT.md](./LOCAL_DATABASE_CLEANUP_REPORT.md)
- [SUPABASE_DATABASE_CLEANUP_REPORT.md](./SUPABASE_DATABASE_CLEANUP_REPORT.md)
- [DATABASE_BACKUP_REPORT.md](./DATABASE_BACKUP_REPORT.md)
