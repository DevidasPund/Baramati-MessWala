# MessMate — System Architecture

- **Frontend (`/frontend`):** React 18 + Vite SPA deployed to Vercel (`https://YOUR-FRONTEND-DOMAIN`). Communicates with backend via `VITE_API_URL`.
- **Backend (`/backend`):** Node.js (>=20) + Express REST API deployed to Render (`https://YOUR-BACKEND-DOMAIN/api`). Uses Prisma ORM for PostgreSQL queries and atomic transactions.
- **Database & Storage:** Supabase PostgreSQL (`DATABASE_URL` / `DIRECT_URL`) and Supabase Storage buckets (`payment-screenshots` private, `customer-profiles` private, `database-backups` private, `food-images` public, `business-assets` public).
- **Authentication:** Stateless JWT (`HS256`) passed via `Authorization: Bearer <token>` header.
