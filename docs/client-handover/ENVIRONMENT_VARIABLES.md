# MessMate — Environment Variables

> **Note:** Never commit actual `.env` files or secret values to Git.

## Backend (Render)
- `NODE_ENV=production`
- `DATABASE_URL` — Supabase PostgreSQL pooled connection URI (`sslmode=require`)
- `DIRECT_URL` — Supabase PostgreSQL direct connection URI (`sslmode=require`)
- `JWT_SECRET` — Random string >= 32 characters
- `JWT_EXPIRES_IN=7d`
- `FRONTEND_URL=https://baramatimesswala.com,https://www.baramatimesswala.com`
- `ALLOW_VERCEL_PREVIEWS=false`
- `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- `WHATSAPP_ENABLED=false` (set `true` only when Meta Cloud API credentials are active)

## Frontend (Vercel)
- `VITE_API_URL=https://YOUR-BACKEND-DOMAIN/api`
- `VITE_APP_NAME=MessMate`
- `VITE_BUSINESS_NAME=Baramati Messwala`
