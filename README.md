# LA VIDA CASA — Cafe POS, Billing & Sales Management System (ESTD. 2026)

Production-ready single-cafe management, POS billing, thermal/A4 invoicing, Kitchen Display, Inventory/Recipe deduction, Expense & Profit tracking, and Excel/CSV/PDF reporting system built for **La Vida Casa** (Currency: INR ₹, Timezone: IST).

## Architecture

- **Frontend (`apps/web`)**: Next.js 14 App Router, TypeScript, Tailwind CSS, Radix/Shadcn UI primitives, Recharts, React Hook Form + Zod, PWA offline queue & service worker.
- **Backend (`apps/api`)**: NestJS REST API, Prisma ORM, PostgreSQL 16, JWT authentication with Role-Based Access Control (Owner/Admin & Cashier/Staff), rate limiting, Helmet, ExcelJS, PDFKit, and immutable Audit Logging.
- **Database (`PostgreSQL 16`)**: Local cluster initialized in `.pgdata/` on port `5433` (for zero-friction local operations) plus full `docker-compose.yml` for containerized deployment on port `5432`.

## Quick Start (Local Windows)

1. Start local PostgreSQL:
   ```powershell
   npm run db:start
   ```
2. Run migrations & idempotent menu seed (12 categories, 59 products, 38 variants):
   ```powershell
   npm run prisma:generate
   npm run prisma:migrate
   npm run prisma:seed
   ```
3. Start API (`http://localhost:4000/api/v1`) and Web (`http://localhost:3000`):
   ```powershell
   npm run dev:api
   npm run dev:web
   ```

## Default Seeded Accounts

- **Owner / Admin**: configured via `SEED_OWNER_EMAIL` / `SEED_OWNER_PASSWORD` in `.env`
- **Cashier / Staff**: configured via `SEED_CASHIER_EMAIL` / `SEED_CASHIER_PASSWORD` in `.env`

> Always set strong unique credentials in `.env` before production deployment.

## VPS Production Deployment (Docker + Nginx + SSL)

See [deploy/VPS_DEPLOYMENT.md](deploy/VPS_DEPLOYMENT.md) for the complete Linux VPS deployment guide, or run:

```bash
git clone https://github.com/naitik185700/la-vida-casa.git
cd la-vida-casa
chmod +x deploy/scripts/*.sh
sudo ./deploy/scripts/vps-setup.sh
```

## Verification & Mandatory Acceptance Test

Run unit tests and full PostgreSQL end-to-end acceptance tests (including the exact ₹307 Cappuccino + Classic Aloo acceptance workflow, ExcelJS workbook parsing, PDFKit receipt check, RBAC enforcement, split payments, cancellations, refunds, and recipe stock deductions):

```powershell
npm run test:api
npm run test:e2e
```

## Database Backup

```powershell
npm run db:backup
```
Creates a timestamped `.sql` dump inside `backups/`.
