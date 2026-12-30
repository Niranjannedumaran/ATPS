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

## Persistence & Real-Time Multi-Device Sync

- **Out-of-the-box local persistence**: Uses **IndexedDB** (`apts_jewellers_crm_db`) so all customers, products, rates, estimates, invoices, receipts, inventory movements, expenses, and audit logs persist across reloads with zero setup and **no fake hardcoded financial data**.
- **Supabase PostgreSQL cloud backend with live Realtime sync**:
  1. Create a Supabase project.
  2. Run the migrations in order in the SQL Editor:
     - `supabase/migrations/001_initial_schema.sql` — normalized schema, indexes, RLS and transaction-safe sequence RPCs.
     - `supabase/migrations/002_crm_sync_table.sql` — `crm_workspace_state` shared workspace snapshot table.
     - `supabase/migrations/003_qr_portal_tokens.sql` — QR token portal tables.
     - `supabase/migrations/004_realtime_workspace.sql` — publishes the workspace table to Supabase Realtime and adds the atomic `append_crm_qr_access_log` RPC.
  3. Copy `.env.example` to `.env` and fill `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (or set them in Vercel project env vars).
- **How live sync works**: On startup the app loads the authoritative cloud snapshot into IndexedDB. Every local commit is pushed (debounced) and all open devices subscribe to PostgreSQL changes via Supabase Realtime websockets; if the socket is unavailable the app falls back to lightweight 8-second `updated_at` metadata polling plus refresh on window focus/visibility. Remote updates are only fetched when they are newer than the local sync timestamp.
- **Security**: Administrator passwords are stored as salted SHA-256 hashes. Switching operators requires that operator's password. Customer QR PDFs use opaque revocable tokens served by `/api/bill`; portal scans append access logs via an atomic RPC and never overwrite the shop workspace.

## Four-Administrator Setup

First-run login accounts: `father` (owner), `rishi`, `wife`, `jeeva` with their initial passwords (`father@123`, `rishi@123`, `wife@123`, `jeeva@123`). Change them immediately from **Change My Password**.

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
