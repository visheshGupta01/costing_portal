# Textile Costing Portal — MVP

A desktop-first costing workspace for cushion-cover export products.

## Stack
- Frontend: Next.js 14, TypeScript, Tailwind CSS
- Backend: Node.js, Express, TypeScript
- Database: PostgreSQL with Prisma ORM
- Authentication: JWT with bcrypt password hashing

## Local development

1. Copy `backend/.env.example` to `backend/.env`, configure PostgreSQL and set a strong JWT secret and initial admin credentials.
2. Run `cd backend && npm install && npx prisma migrate dev && npm run dev`.
3. Copy `frontend/.env.example` to `frontend/.env.local`, set `NEXT_PUBLIC_API_URL=http://localhost:4000/api`.
4. Run `cd frontend && npm install && npm run dev`.

The MVP covers login, dashboard, searchable costings, live cushion-cover calculations, draft/final saves, detail/edit/duplicate, and admin user management. Exchange rates are manually entered. Only the cushion-cover costing engine is included.
