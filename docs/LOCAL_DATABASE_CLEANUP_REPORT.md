# Local Database Cleanup Report (`messmate_staging`)

**Host:** `127.0.0.1:5433` (PostgreSQL 17.10)  
**Database:** `messmate_staging`  
**Pre-Cleanup Backup:** `backups/local_messmate_staging_precleanup_2026-12-11T14-21-58-683Z.dump` (`79,805` bytes, SHA-256 `4adef2055d719798071da479e46278f975c5f3ee834cbb9e3d6ae41e8d818a7c`)

---

## Before & After Record Counts

| Table | Before | Deleted | Preserved (After) | Notes |
| :--- | :---: | :---: | :---: | :--- |
| `User` | 7 | 6 | 1 | Preserved `admin@baramatimesswala.com` (`SUPER_ADMIN`, `isActive: true`) |
| `Customer` | 4 | 4 | 0 | Removed `BMW-2026-001`..`004` (`9999900001`, `9888836741`, `9898980077`, `9876543210`) |
| `Staff` | 0 | 0 | 0 | Empty |
| `SubscriptionPlan` | 3 | 1 | 2 | Removed legacy `MVR-01`; preserved `M-LUNCH-ONLY` (`₹1,800`) & `M-FULL-2MEAL` (`₹3,500`) |
| `Subscription` | 4 | 4 | 0 | Dependent test subscriptions removed |
| `Invoice` | 1 | 1 | 0 | Dependent test invoice removed |
| `InvoiceItem` | 1 | 1 | 0 | Dependent test invoice item removed |
| `AuditLog` | 210 | 210 | 0 | Staging QA audit logs cleared |
| `BusinessSettings` | 1 | 0 | 1 | **Preserved** |
| All other 11 tables | 0 | 0 | 0 | Already empty |

## Post-Cleanup Health & Integrity
- **Foreign Keys:** `20` preserved
- **Unique Constraints:** `48` preserved
- **Indexes:** `79` preserved
- **Failed Operations:** `0`
- **Remaining Test Records:** `0`
