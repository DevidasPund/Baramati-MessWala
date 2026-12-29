# MessMate – Test Data Cleanup Guide

Use [scripts/cleanup-test-data.mjs](file:///c:/Users/devid/Downloads/Baramati_MessWala/scripts/cleanup-test-data.mjs) to safely inspect and remove synthetic test records from a **local staging** database (`127.0.0.1` / `localhost` only).

## Safety Guarantees
- **DRY RUN by default:** Running without `--execute` never deletes or modifies any record.
- **Production blocked:** The script refuses to run if `NODE_ENV=production`, if `DATABASE_URL` contains `supabase`, or if the host is not `localhost` / `127.0.0.1`.
- **Confirmation phrase required:** Deletion only proceeds when both `--execute` and `--confirm=DELETE_TEST_DATA_CONFIRMED` are passed.

## Step 1 — Dry Run (Inspect Only)
```powershell
node --env-file=backend/.env.staging scripts/cleanup-test-data.mjs
```
Review the printed list of matched test customers, staff, payments, attendance, subscriptions, meal requests, and complaints.

## Step 2 — Execute Deletion (Staging Only)
Only after verifying the dry-run output:
```powershell
node --env-file=backend/.env.staging scripts/cleanup-test-data.mjs --execute --confirm=DELETE_TEST_DATA_CONFIRMED
```
