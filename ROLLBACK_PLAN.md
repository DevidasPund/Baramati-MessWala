# MessMate — Security Hardening Rollback Plan

**Current Baseline Before Security Hardening:** `ed2e659` on branch `upgrade-v2`  

---

## 1. Code Rollback (Git)

If a regression is observed in staging or after deployment:

```bash
# Revert the security hardening commit cleanly without rewriting history
git revert <SECURITY_HARDENING_COMMIT_SHA>
```

Or to inspect differences against `ed2e659`:

```bash
git diff ed2e659..HEAD
```

---

## 2. Database & Storage Safety

- **Zero schema changes** were made in this security hardening pass.
- **Zero database records** were modified or deleted.
- Existing Supabase Storage buckets and files remain intact.
- If a client temporarily cannot reach Supabase Storage from local dev, unsetting `SUPABASE_SERVICE_ROLE_KEY` in local `.env` (non-production only) automatically restores local disk fallback in `uploads/`.

---

## 3. CORS / Frontend Rollback

- If a legitimate Vercel preview domain is blocked by the explicit CORS allowlist, add that exact preview origin to `CORS_ALLOWED_ORIGINS` (comma-separated) in Render Environment Variables — **do not** re-enable wildcard `*.vercel.app`.
