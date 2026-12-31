# ChangedItems.md — R.JewelleryShopCRM (APTS Jewellers)

## Master GST Engine Audit, Sticky Summary & Invoice Full-View Fix (2027-01-01)

### Audit conclusion — single calculation engine already in place
The application already centralizes all jewellery math in **`src/lib/domain/valuation.ts`** (`calculateLineItem` + `calculateDocumentValuation`), using integer-paise arithmetic from `src/lib/domain/money.ts`. The Billing summary, Estimates, invoice persistence (`CrmContext.createInvoice`), the on-screen/print A4 (`PrintModal.tsx`) and the customer QR PDF (`pdfInvoice.ts`) all consume the same `ValuationItemInput` / `DocumentValuationResult`; no component re-derives GST or totals independently. This round verified the engine against the master scenarios rather than rebuilding it.

### Problems discovered & fixed
1. **CRITICAL — invoice/receipt could be clipped and not fully scrollable.** The print sheet uses `overflow: hidden` (rounded corners), which makes a flex item's automatic minimum size `0`. Inside the overlay's column flex layout the sheet was shrunk to ~376 px and clipped while the overlay reported no overflow (`scrollHeight == clientHeight`), so the bottom (totals, terms, signature) was unreachable. Fixed by adding `shrink-0` + `mx-auto` to the toolbar, QR notice and both invoice/receipt sheets, and hardening the overlay (`overflow-x-hidden overscroll-contain`, responsive padding). Browser-verified: sheet now keeps its full ~1237 px height, overlay scrolls ~861 px and the authorised-signatory block is reachable.
2. **Old Gold Exchange GST treatment was presented as an equal casual dropdown.** Default remains **After GST** (exchange is a customer settlement/credit, not a discount). The Before-GST mode is moved into an explicit auditable `<details>` advanced setting with a warning that an accountant must approve it. Engine behavior unchanged and both modes are tested.
3. **Live summary did not expose the full A–D structure.** Added a Gross/Stone/Net weight triad, Item Discounts row, zero-value rows are now hidden (Wastage, Labour, Stone+Other, discounts), and a dedicated **Settlement** block: Old Gold Exchange credit, existing Advance-on-Account (informational, not auto-applied), Paid Now, and prominent **Balance Payable**.
4. **Ambiguous GST mode control.** The old `Excl/Incl` toggle was mistaken for "exclude GST". Replaced with an explicit per-line **GST Extra / GST Incl / No GST** select; added summary-wide **Default n%** and **Exclude GST (0%)** actions.
5. **Dashboard rate chips looked like duplicate wrong gold prices.** Silver rates entered with gold-style quality labels (e.g. a Silver `22K / 916 Gold` at ₹165/g) were rendered without the metal. Chips now show an explicit color-coded **Gold/Silver/…** tag + quality + rate, sorted Gold → Silver. Added shared `metalTypeLabel` / `metalSortRank` in `src/lib/domain/display.ts`.
6. **Sticky summary robustness.** Right column is now a fixed-height (`lg:h-[calc(100vh-84px)]`) sticky flex panel; the weight/value body scrolls internally (`min-h-0 overflow-y-auto`) while the GST + Grand Total + Issue footer is a permanent flex child. Breakpoint lowered `xl → lg` so 1366×768 laptops at 125% Windows scaling (1093 CSS px) still get the side panel.

### Formulas (as implemented in `valuation.ts`)
- Net Metal Wt = Gross Wt − Stone Wt (stone is the only non-metal deduction in this jewellery domain; see Assumptions).
- Wastage Wt: `percent_weight` → Net × %/100; `weight_grams` → entered grams; other modes add **value** only. Billable Wt = Net + Wastage Wt. Wastage is never subtracted; weights clamped ≥ 0; weights rounded to 3 dp.
- Metal Value = Net Wt × purity-specific Rate/g (purity is **not** applied again — the entered rate already matches the selected quality).
- Wastage value modes: flat ₹, % of Metal Value, ₹/g × Net Wt, Wt-g × Rate/g. Labour: flat, % of Metal Value, ₹/g × Net Wt.
- Line pre-tax = Metal + Wastage + Labour + Stone + Other − Item Discount.
- Exclusive GST: Taxable = pre-tax; GST = Taxable × rate/100. Inclusive: Taxable = roundPaise(Gross × 100 / (100 + rate)); GST = Gross − Taxable.
- Intra-state: CGST = floor(Tax/2), SGST = Tax − CGST (exact split); Inter-state: IGST = full Tax. The two structures are mutually exclusive by place-of-supply vs seller state.
- Invoice discount and **Before-GST** exchange are allocated proportionally across lines (preserves per-line GST/HSN reconciliation); **After-GST** exchange only reduces the final payable.
- Round-off = nearest rupee (paise); Grand Total = Taxable + GST − After-GST exchange + Round-off.

### GST assumptions requiring jeweller/accountant confirmation
- Finished jewellery under HSN **7113** defaults to **3% total GST** (CGST 1.5% + SGST 1.5% intra; IGST 3% inter). Making charges shown separately remain part of the same taxable jewellery supply and are **not** auto-rated at 5%.
- Independent job-work / repair services may legitimately use a different HSN/rate — the per-line HSN + GST% fields already support this and are snapshotted onto the invoice.
- Personal old-jewellery exchange is treated as a separate settlement consideration (After-GST credit) by default; the Before-GST scheme is opt-in and documented on the bill.

### Files modified this round
- `src/lib/domain/__tests__/masterGstEngine.test.ts` (NEW, 18 tests / 15 scenarios + seeded 100-bill fuzz invariants).
- `src/pages/BillingPage.tsx` — GST mode select wiring, global GST actions, A–D summary reorganisation, settlement block, exchange advanced treatment, sticky flex panel, zero-row hiding.
- `src/components/billing/LineItemEditor.tsx` — explicit GST Extra/Incl/No-GST select + `defaultGstRate` prop.
- `src/pages/EstimatesPage.tsx` — pass `defaultGstRate`.
- `src/components/print/PrintModal.tsx` — flex-shrink/scroll fix so the full invoice & receipt are reachable; overlay scroll hardening.
- `src/pages/DashboardPage.tsx` + `src/lib/domain/display.ts` — metal-aware rate chips.
- `BUSINESS_RULES.md` — GST mode, settlement and sticky-summary documentation.

### Tests executed
- `npx tsc --noEmit` — clean.
- `npm test -- --run` — **109/109 passing across 11 files** (includes the new 18 master scenarios: exclusive/inclusive GST, CGST/SGST, IGST, weights, metal value, all making modes, multi-rate items, discounts, exchange both treatments, rounding, invalid inputs, snapshot immutability, and randomized reconciliation).
- `npm run build` — production build succeeds.
- Browser verification (Chromium via in-app browser, real cloud data): invoice `INV/APTS-03/001` — sheet height 1237 px (was clipped at 376), overlay max-scroll 861 px, signature reachable; **Exclude GST (0%)** sets CGST/SGST/Total GST to ₹0.00 with confirmation; GST footer remains pinned across page scroll.

### Known limitations
- No separate "Other Non-Metal Weight" field: stone weight is the sole non-metal deduction used by this business; adding a redundant field was avoided. Can be added as an optional migrated field if the shop tracks other non-metal inserts.
- Sticky side panel activates at `lg` (≥1024 CSS px); below that the bill stacks and the summary appears after the form. A compact mobile sticky-total bottom bar with expandable breakdown is the recommended next enhancement.
- The customer QR PDF (`src/lib/domain/pdfInvoice.ts`) and server PDF (`api/bill.ts`) share the same engine numbers but use a separate jsPDF layout; the on-screen/printed A4 React template is the primary print path.

---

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
