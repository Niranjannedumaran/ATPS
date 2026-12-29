# PROJECT_PLAN.md — R.JewelleryShopCRM (APTS Jewellers)

## 1. Repository Audit Summary

- **Workspace Path**: `c:\Users\Niranjan\Desktop\APTS`
- **Existing Files**: Empty workspace (greenfield build).
- **Reference Assets Provided**: 7 screenshots from the shop's legacy FileMaker Pro system (`R.JewelryShopCRM`) for **APTS JEWELLERS** (`3/19, Makery Complex, Alangayam Road, Tirupattur 635601`, Phone: `9486246536 / 9894211474`, Tagline: `"Certified 22K/916 Gold — BIS Hallmark"`, `"Jewelry That Speaks from the Heart"`).
- **Legacy Workflows Preserved & Modernized**:
  - Customer registration & Contact Diary (`#CU0001` legacy format supported as alias/reference alongside modern UUID primary keys).
  - Customer legacy fields preserved: Gender, Father's Name, Mother's Name, Status (`Excellent`, `Good`, etc.) plus modern CRM categories, GSTIN, PAN, and notes.
  - Product catalogue (`#PR0001`…) with `Move to Estimate` action.
  - Estimate (`#EST0001`…) with `Move to Invoice` preserving exact rates & valuations.
  - Invoice (`TAX INVOICE`) with Description, Qty, Purity, Grs.Wt, Stone.Wt, Net.Wt, Rate, Kdm.c / Wastage / Labour, GST breakdown (SGST, CGST, IGST), Discount, Grand Total, Balance Pending, Status.
  - Upgraded with: **4-Admin accountability**, **dedicated Receipts & Split Payments**, **Gold & Silver Rate history ledger**, **Inventory movement ledger**, **Expenses**, **Reports & Analytics**, **Audit logs**, **A4 Print Engine**, and **Versioned JSON Backup/Restore**.

## 2. Technology Stack

- **Frontend**: React 19 + Vite + TypeScript (strict)
- **Styling**: Tailwind CSS v4 with custom design tokens (Warm off-white `#F8F6F1`, White surfaces `#FFFFFF`, Charcoal `#1A1D21`, Antique Gold `#A67C2E`, Deep Slate-Teal print/brand accent `#0C3B4E`)
- **Icons**: Lucide React (`lucide-react`)
- **Charts**: Recharts (`recharts`)
- **Forms & Validation**: Zod (`zod`)
- **Data Layer**:
  - **Repository / Service Layer** (`src/lib/db/`): Abstraction supporting both:
    1. **Local Persistent Database (IndexedDB)** — Zero-config, works immediately offline/locally with transactional persistence across reloads, real indexing, and atomic document sequences.
    2. **Supabase PostgreSQL** — Complete SQL migration in `supabase/migrations/001_initial_schema.sql` with all 31 tables, RLS policies, and sequence RPCs, activated via `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY`.
- **Testing**: Vitest (`vitest`) for unit testing financial, valuation, GST, number-to-words, payment, balance, admin attribution, and backup logic.

## 3. Module Breakdown

1. **Dashboard** — Live KPIs, sales trend charts, payment method breakdown, recent transactions, admin performance, activity feed.
2. **Customers** — Full CRM, duplicate detection, Contact Diary, dedicated Customer Detail page with 360° history.
3. **Products & Jewellery** — Catalogue, HUID, purity, weights, stock status, manual entry fallback, `Move to Estimate`.
4. **Gold & Silver Rates** — Manual daily rates (24K, 22K/916, 18K, 14K, Silver, custom) + full historical rate log.
5. **Estimates** — Create/edit/duplicate/print/convert to invoice preserving snapshots.
6. **Sales & Billing** — Split-screen billing + live A4 invoice preview, quick-add customer, catalogue + manual item entry, manual quality/rate/wastage/labour/KDM/override, old gold exchange, GST engine, PAN warning.
7. **Invoices** — Register, search, filter, A4 print, cancel with reason (no silent deletion).
8. **Receipts & Payments** — Separate module, mandatory **Admin 01–04** selector, split payments, multi-invoice allocation, cancellation/reversal ledger, printable receipt.
9. **Inventory** — Movement ledger (stock in/out/sale/return/exchange/adjustment).
10. **Admin Management** — 4 configurable admin profiles, permissions matrix, per-admin collection & sales analytics.
11. **Expenses** — Shop expenses separate from receipts, category & monthly summaries.
12. **Reports & Analytics** — Sales, Collections, GST/HSN, Admin comparison, Customer reports, CSV export & print.
13. **Activity & Audit Logs** — Immutable record of mutations, cancellations, rate changes.
14. **Settings** — Shop profile (APTS Jewellers), bank/UPI, numbering sequences, compliance settings, theme toggle, JSON Backup & Restore.

## 4. Implementation Phases

- Phase 1: Architecture & planning docs (`PROJECT_PLAN.md`, `DATABASE_SCHEMA.md`, `BUSINESS_RULES.md`, `DESIGN_SYSTEM.md`, `TEST_PLAN.md`).
- Phase 2: Vite + React + TypeScript + Tailwind v4 setup, design tokens, Lucide icons, fonts.
- Phase 3: Domain engines (`money.ts`, `numberToWords.ts`, `valuation.ts`, `gst.ts`, `backup.ts`) + Vitest unit tests.
- Phase 4: Supabase SQL schema (`001_initial_schema.sql`) + IndexedDB persistent repository + Auth/Session context + initial shop/admin/category bootstrap (no fake financial data!).
- Phase 5: Responsive application shell (collapsible sidebar, mobile drawer, top bar, global search, quick-create, theme switcher).
- Phase 6: All 14 functional modules connected to real persistence.
- Phase 7: Professional A4 GST Invoice & Receipt print templates + JSON backup/restore UI.
- Phase 8: Automated test run, TypeScript type-check, production build verification, and `ChangedItems.md`.
