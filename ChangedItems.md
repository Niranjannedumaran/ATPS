# ChangedItems.md — R.JewelleryShopCRM (APTS Jewellers)

## Initial Build & Complete Implementation

### Planning & Architecture Documents
- `PROJECT_PLAN.md` — Repository audit of empty workspace, legacy FileMaker APTS Jewellers analysis, stack, modules, and phases.
- `DATABASE_SCHEMA.md` — 31-table normalized PostgreSQL schema design.
- `BUSINESS_RULES.md` — Decimal-safe paise arithmetic, jewellery valuation, GST, old gold exchange, snapshot protection, and 4-admin accountability rules.
- `DESIGN_SYSTEM.md` — Warm off-white, charcoal, antique gold, and APTS slate-teal heritage print design tokens.
- `TEST_PLAN.md` — Unit test coverage & E2E verification scenarios.

### Core Domain Engines (`src/lib/domain/`)
- `money.ts` — Integer paise arithmetic, gram rounding, round-off, Indian currency formatting.
- `numberToWords.ts` — Indian numbering words (`Thousand`, `Lakh`, `Crore`, `Rupees`, `Paise`).
- `gst.ts` — GSTIN/PAN validation, Indian state codes, intra-state/inter-state logic, PAN threshold reminder.
- `valuation.ts` — Pure TypeScript jewellery valuation engine (Net Wt, Gold Value, Wastage flat/%/wt%, Labour flat/%/per-gram, Stone, Other, Discount, Manual Combined Override preserving original breakdown, CGST/SGST/IGST, Tax-inclusive/exclusive, Old Gold Exchange pre/post GST, HSN tax summary).
- `payments.ts` — Split payment exact-sum validation, invoice balance computation, mandatory responsible admin check.
- `backup.ts` — Versioned JSON export, validation, checksum verification, and safe merge/restore helpers.
- `__tests__/domain.test.ts` — 15 passing Vitest unit tests covering financial math, valuation, GST, exchange, split payments, balances, and admin attribution.

### Database & Persistence
- `supabase/migrations/001_initial_schema.sql` — 31-table Supabase PostgreSQL migration with RLS policies and concurrency-safe `next_invoice_number` / `next_receipt_number` RPCs.
- `.env.example` — Optional Supabase environment variables.
- `src/lib/db/defaults.ts` — Clean APTS Jewellers bootstrap with 4 configurable admins (`Admin 01`–`04`) and zero fake financial records.
- `src/lib/db/storage.ts` — IndexedDB persistence adapter & document sequence formatting (max 16-char GST invoice numbers).
- `src/context/CrmContext.tsx` & `src/context/ToastContext.tsx` — Unified state, audit logging, inventory ledger deltas, and toast feedback.

### Application Shell, Modules & Print Templates
- `src/components/layout/AppShell.tsx` — Responsive collapsible sidebar, mobile drawer, top bar, global search, alerts, quick-create, theme toggle, operator switcher.
- `src/components/ui/Primitives.tsx` — Reusable Card, Button, Field, Input, Select, Textarea, Badge, PageHeader, EmptyState, Modal.
- `src/components/billing/LineItemEditor.tsx` — Catalogue + manual entry jewellery line item editor with live calculation and override.
- `src/components/print/PrintModal.tsx` — A4 GST Tax Invoice (APTS Jewellers slate-teal `#0C3B4E` branding) & Payment Receipt print templates.
- All 15 views in `src/pages/`: Dashboard, Customers, Customer Detail, Products & Jewellery, Gold & Silver Rates, Estimates, Sales & Billing, Invoices, Receipts & Payments, Inventory, Admin Management, Expenses, Reports & Analytics, Activity & Audit Logs, Settings & Backup.
- `README.md` — Setup, database, backup, and usage documentation.

### Bug Fixes
- Fixed `hint` prop placement on `<Field>` instead of `<Input>` in `src/pages/ProductsPage.tsx`.

### Verification Status
- `npm run test`: 15/15 passing (`src/lib/domain/__tests__/domain.test.ts`)
- `npx tsc --noEmit`: 0 errors
- `npm run build`: Passed cleanly (`dist/` generated, 2037 modules transformed)

### Remaining / Optional Future Enhancements
- Connect live Supabase auth/queries automatically when `.env` credentials are supplied (current schema SQL is production-ready in `supabase/migrations/001_initial_schema.sql`).
- Optional QR code PNG generation from `upiId` on printed invoices.
