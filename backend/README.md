# Express API

Node.js + Express + TypeScript API backed by PostgreSQL and Prisma.

## Setup
```bash
npm install
cp .env.example .env
# Set DATABASE_URL, JWT_SECRET and bootstrap ADMIN credentials
npx prisma generate
npx prisma migrate dev
npm run dev
```

API base path: `/api`. Health check: `GET /api/health`.

The first startup creates the administrator configured by `ADMIN_EMAIL` and `ADMIN_PASSWORD` if the account does not already exist. Passwords use bcrypt. All costing and admin endpoints require a bearer token; admin endpoints additionally require the ADMIN role.
