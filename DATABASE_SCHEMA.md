# DATABASE_SCHEMA.md — R.JewelleryShopCRM

PostgreSQL schema (Supabase-ready in `supabase/migrations/001_initial_schema.sql`) mirrored by the local IndexedDB repository for zero-config operation.

## Design Principles

- **UUID primary keys** (`uuid` / string UUID v4) for all entities.
- **Human-readable unique document numbers**: customer codes (`APTS-01`), per-customer document numbers (`EST/APTS-01/001`, `INV/APTS-01/001`, `RCP/APTS-01/001`, `ORD/APTS-01/001`), per-customer item refs (`APTS-01-001`), product codes (`#PR0001`) and shop-level expense numbers (`EXP/26-27/0001`).
- **Integer paise representation** for monetary totals in calculations; `numeric(14,2)` in SQL; `numeric(12,3)` for weights (grams to 0.001g precision).
- **Transaction snapshots**: Rate, purity, HSN, tax rate, shop details, and customer billing info are snapshotted onto `estimates`, `invoices`, and their line items. Changing today's gold rate never mutates historical documents.
- **No silent deletion of financial records**: Invoices, receipts, and payments use `status = 'cancelled'` + reason + reversal records + `audit_logs`.
- **Two separate admin columns**: `created_by` (authenticated operator) and `responsible_admin_id` (manually selected from Admin 01–04).

## 31 Core Entities

| # | Table | Purpose |
|---|-------|---------|
| 1 | `shops` | Multi-shop ready tenant table (defaults to APTS Jewellers) |
| 2 | `users` | Authenticated login accounts |
| 3 | `admin_profiles` | The 4 configurable administrators (`Admin 01`–`Admin 04`) |
| 4 | `roles` | Owner, Admin, Billing Operator, Sales Staff |
| 5 | `permissions` | view, create, edit, delete, cancel, export, manage_settings, manage_admins |
| 6 | `role_permissions` | Many-to-many role ↔ permission grants |
| 7 | `customers` | Customer CRM master (includes legacy Father's/Mother's Name, Gender, Status + GSTIN/PAN/Category) |
| 8 | `customer_notes` | Follow-up notes & Contact Diary entries |
| 9 | `customer_activity` | Timeline events per customer |
| 10 | `product_categories` | Rings, Chains, Necklaces, Earrings, Bangles, Bracelets, Pendants, Coins, Silver articles, Other |
| 11 | `products` | Jewellery catalogue (metal, purity, HSN, default weights, HUID, design no, supplier) |
| 12 | `product_stock` | Current derived stock balance cache (qty & weight per product/location) |
| 13 | `inventory_movements` | Immutable ledger: opening, purchase, stock_in, stock_out, sale, return, exchange, adjustment |
| 14 | `metal_rates` | Latest active rate per metal/purity |
| 15 | `rate_history` | Immutable history of every manual rate update |
| 16 | `estimates` | Quotations header with validity, status, snapshots |
| 17 | `estimate_items` | Quotation line items preserving manual valuation |
| 18 | `invoices` | GST Tax Invoices header (max 16-char unique FY number, exchange, totals, balance) |
| 19 | `invoice_items` | Line items preserving purity, weights, rate, wastage, labour, stone, other, override |
| 20 | `invoice_tax_lines` | HSN/SAC-wise CGST/SGST/IGST summary lines |
| 21 | `receipts` | Dedicated payment receipts with mandatory `responsible_admin_id` |
| 22 | `receipt_allocations` | Allocates receipt amount across one or more invoices |
| 23 | `receipt_payment_methods` | Split payment components (cash, upi, card, bank_transfer, cheque, other) |
| 24 | `payment_reversals` | Cancellation/reversal records for cancelled receipts |
| 25 | `expense_categories` | Rent, Salary, Electricity, Transport, Maintenance, Marketing, Office, Other |
| 26 | `expenses` | Shop operational expenses (separate from customer receipts) |
| 27 | `audit_logs` | Immutable audit trail (entity, action, before, after, user, reason, timestamp) |
| 28 | `shop_settings` | Supplier profile, GSTIN, state code, bank/UPI details, compliance rules, numbering config |
| 29 | `invoice_sequences` | Financial-year transaction-safe invoice counter |
| 30 | `receipt_sequences` | Financial-year transaction-safe receipt counter |
| 31 | `document_attachments` | Optional attachment metadata (UPI QR, bills, expense receipts) |

## Key Relationships

- `customers (1) -> (N) estimates`, `invoices`, `receipts`, `customer_notes`, `customer_activity`
- `estimates (1) -> (0..1) invoices` via `converted_invoice_id` (original estimate preserved)
- `invoices (1) -> (N) invoice_items`, `invoice_tax_lines`, `receipt_allocations`
- `receipts (1) -> (N) receipt_payment_methods`, `receipt_allocations`, `(0..N) payment_reversals`
- `admin_profiles (1) -> (N) receipts` via `responsible_admin_id` (immutable attribution)
- `products (1) -> (N) inventory_movements`
