# MessMate — Deployment Guide

## 1. Backend (Render)
1. Connect GitHub repository to Render (`render.yaml`, `rootDir: backend`).
2. Build Command: `npm install && npx prisma generate`
3. Start Command: `node src/server.js`
4. Health Check Path: `/api/health`
5. Configure all required environment variables (see `ENVIRONMENT_VARIABLES.md`).
6. Verify `GET https://YOUR-BACKEND-DOMAIN/api/health` returns `200 OK` with `database.status: "connected"`.

## 2. Frontend (Vercel)
1. Connect GitHub repository to Vercel (`rootDir: frontend`).
2. Set `VITE_API_URL=https://YOUR-BACKEND-DOMAIN/api`.
3. Deploy and verify `https://YOUR-FRONTEND-DOMAIN` loads without console errors.
