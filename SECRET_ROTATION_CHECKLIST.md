# MessMate — Secret Rotation Checklist

> **Important:** Do not auto-rotate credentials during local development without updating Render/Vercel environment variables simultaneously.

---

## Secrets to Rotate Before/At Production Cutover

1. **`JWT_SECRET` (Render)**
   - Generate new secret: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   - Update in Render Dashboard -> Environment.
   - Note: Rotating invalidates all active user JWT sessions (users must re-login).

2. **`SUPABASE_SERVICE_ROLE_KEY` & `SUPABASE_ANON_KEY` (Supabase + Render)**
   - Rotate in Supabase Dashboard -> Project Settings -> API if keys were ever shared or exposed locally.
   - Update immediately in Render Environment (`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`).

3. **`DATABASE_URL` / `DIRECT_URL` PostgreSQL Password (Supabase + Render)**
   - Reset DB password in Supabase Dashboard -> Project Settings -> Database.
   - Update `DATABASE_URL` and `DIRECT_URL` in Render Environment.

4. **Demo / Default Account Passwords**
   - Audit `users` table for any seeded demo emails (`admin@baramatimesswala.com`, `staff@baramatimesswala.com`, `customer@baramatimesswala.com`).
   - Rotate production Admin password or deactivate unused demo accounts via Admin panel / SQL update with fresh `bcrypt` hash.

5. **WhatsApp / Email API Keys (`WHATSAPP_ACCESS_TOKEN`, `EMAIL_API_KEY`)**
   - Rotate in Meta Developer / Resend / Brevo dashboards if previously used in staging/testing.
