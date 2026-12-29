# R.JewelleryShopCRM — APTS Jewellers

Complete Jewellery Business CRM, GST Billing, Inventory Movement Ledger, Four-Administrator Receipt Accountability & Reporting System built for **APTS Jewellers** (`3/19, Makery Complex, Alangayam Road, Tirupattur 635601`).

## Quick Start

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.

## Scripts

- `npm run dev` — Start Vite development server
- `npm run test` — Run automated Vitest domain & calculation unit tests
- `npm run typecheck` — Run strict TypeScript check (`tsc --noEmit`)
- `npm run build` — Build production bundle in `dist/`

## Persistence & Database Setup

- **Out-of-the-box local persistence**: Uses **IndexedDB** (`apts_jewellers_crm_db`) so all customers, products, rates, estimates, invoices, receipts, inventory movements, expenses, and audit logs persist across reloads with zero setup and **no fake hardcoded financial data**.
- **Supabase PostgreSQL (optional production cloud backend)**:
  1. Create a Supabase project.
  2. Run `supabase/migrations/001_initial_schema.sql` in the SQL Editor to create all 31 normalized tables, indexes, RLS policies, and transaction-safe invoice/receipt sequence RPCs.
  3. Copy `.env.example` to `.env` and fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

## Four-Administrator Setup

Navigate to **Admin Management** to rename and configure **Admin 01**, **Admin 02**, **Admin 03**, and **Admin 04**, assign roles (`owner`, `admin`, `billing_operator`, `sales_staff`), and toggle permissions (`view`, `create`, `edit`, `delete`, `cancel`, `export`, `manage_settings`, `manage_admins`).

Every payment receipt strictly requires manually selecting a **Responsible Administrator** (`Admin 01–04`), stored separately from the active operator (`Created By`).

## Backup & Recovery

Navigate to **Settings → Data Backup & Recovery** to export a versioned JSON backup (with FNV-1a integrity checksum) or validate, preview, merge, or restore an existing backup file.

## Documentation

- `PROJECT_PLAN.md`
- `DATABASE_SCHEMA.md`
- `BUSINESS_RULES.md`
- `DESIGN_SYSTEM.md`
- `TEST_PLAN.md`
- `ChangedItems.md`
