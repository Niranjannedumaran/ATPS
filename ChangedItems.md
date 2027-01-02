# ChangedItems.md — R.JewelleryShopCRM (APTS Jewellers)

## Printed Invoice Header Polish & Narrower Side Margins (2027-01-02)

- **Bigger deity artwork, BIS hallmark and shop name**: increased the deity emblem, BIS hallmark logo and shop name size in the print preview and in the QR-generated PDF (plus the customer portal PDF) so the header is more prominent when printed.
- **Platinum added to the tagline**: header tagline now reads **Gold • Silver • Diamond • Platinum** across print preview and PDFs.
- **Less white space on both sides**: reduced left/right page margins — print preview section padding `px-6 → px-4` (and inline card margins `mx-6 → mx-4`), `@page` margin `6mm → 4mm` with print zoom adjusted (`0.942857 → 0.961905`) to keep the sheet's design width unchanged, and QR PDF side margin `12mm → 8mm` with table column bounds recalibrated to use the extra width.
- Verified print preview screen vs print layout alignment and **1-page A4/Letter** output for 1-, 2- and 4-item invoices and receipts; QR PDFs for 2-item and 4-item invoices remain **1 page** with clean table columns and header artwork.

### Files modified
- `src/components/print/PrintModal.tsx`, `src/index.css`
- `api/bill.ts`, `src/lib/domain/pdfInvoice.ts`
- `ChangedItems.md`

---

## Printed Invoice & QR Bill PDF: Text One Size Larger (2027-01-02)

- **Browser print preview / Print button**: bumped invoice text sizes by one step for better print legibility — top labels, customer/consignee details, invoice details, item table headers and rows, item detail lines (Ref/HUID/wastage/labour), totals, weight summary, amount in words, bank details, summary box, declaration and footer. Shared QR labels and detail rows were enlarged as well.
- **QR-scanned PDF (`api/bill.ts`)**: enlarged the corresponding fonts by one step (shop name, address, customer/invoice details, table header, item rows and detail lines, totals, weight summary, amount in words, bank labels, QR labels, summary card and declaration) so the PDF still matches the print preview.
- Verified print preview and generated PDFs remain **1 page on A4 and Letter** for 1-item, 2-item and 4-item invoices; table values, purity (`22K / 916`), QR codes, deity/hallmark artwork and signature all render cleanly.

### Files modified
- `src/components/print/PrintModal.tsx`, `src/components/qr/QrCodeSvg.tsx`
- `api/bill.ts`
- `ChangedItems.md`

---

## Dashboard Monthly View, Daily Metal Rate History & Separate Yearly Audit (2027-01-02)

- **Dashboard keeps the monthly view**: the Sales & Collection Trend now defaults to **Month** (previously 30D), while the KPI cards continue showing Today's and Monthly Sales / Collections. Full-year reporting was not mixed into the dashboard.
- **Daily metal prices reset/delete cleanly with yesterday's price archived in history**:
  - The start-of-day auto-expire now saves yesterday's gold/silver rates into **Rate History** (`Daily Gold Rate` / `Daily Silver Rate`, with the original effective date and an explanatory remark) **before** clearing the active daily rates to default.
  - Deleting today's daily rates also archives them to Rate History, and updating a same-day rate archives the superseded value.
  - The daily-rate card and notices now explain this behaviour; Rate History shows `—` for purity on daily-rate rows (purity is not applicable to the generic daily rate).
  - The Dashboard header strip now shows **Today's Metal Rates** (effective daily rates that reset each day) instead of persistent stale rates, and shows a clear reset/not-set message when no rates are active.
- **Yearly Audit is a separate Financial-Year page** (Insights → **Yearly Audit (Financial Year)**):
  - Select any financial year (`1 Apr – 31 Mar`) from the years present in the data.
  - Shows 6 yearly KPIs (Total Sales, Collections, GST Collected, Expenses, Net Cash Flow, Year-End Outstanding), a monthly sales/collections/expenses chart, and a **12-month audit statement** (invoices, taxable, GST, sales, collections, expenses, net cash, outstanding) with totals.
  - Includes GST summary (Taxable, CGST, SGST, IGST), **Four-Admin yearly accountability**, cancelled invoices/receipts **audit exceptions** with reasons, yearly document counts including archived daily rates, CSV export, and print.
- Added regression test for archiving daily rates into history (114 tests passing); production build succeeds.

### Files modified
- `src/lib/domain/dailyRates.ts`, `src/lib/domain/__tests__/dailyRates.test.ts`
- `src/context/CrmContext.tsx`
- `src/components/rates/DailyRatesCard.tsx`, `src/pages/RatesPage.tsx`, `src/pages/DashboardPage.tsx`
- `src/pages/YearlyAuditPage.tsx` (new), `src/types/models.ts`, `src/components/layout/AppShell.tsx`, `src/App.tsx`
- `ChangedItems.md`

---

## QR Bill PDF: Larger Table Text, Header Images & Shop Name (2027-01-02)

- **Improved readability of the QR-scanned PDF**:
  - Slightly enlarged the **shop name** (18pt → 20pt), the **Murugan deity artwork** (14.4×17.3mm → 16.2×19.5mm) and the **BIS hallmark logo** (15.5×13.5mm → 17.5×15.2mm).
  - Increased table typography: header labels 5.5pt → 6.2pt, item title 7.2pt → 7.8pt, item detail lines 5.5pt → 6pt, data columns 6.8pt → 7.4pt, and TOTAL row 6.7pt → 7.2pt, with matching row heights so nothing overlaps.
  - Kept the PURITY column slightly tighter so `22K / 916` doesn't truncate at the larger size.
  - Verified 3-item (`INV/APTS-02/002`) and 4-item (`INV/APTS-04/002`) PDFs still render as **1 page A4** (~197 KB).

### Files modified
- `api/bill.ts`, `ChangedItems.md`

---

## QR Digital Bill PDF Matches Print Preview (2027-01-02)

- **QR-scanned invoice PDF now mirrors the on-screen print preview**:
  - Header now shows the **Murugan deity artwork** on the left and the **BIS hallmark logo aligned on the right** of the showroom title, plus the same micro bar (`GSTIN | GST Tax Invoice | Original for Recipient`) and teal-to-gold brand accent bar.
  - Customer and invoice metadata blocks use the preview's alignment/heading styling; the item table uses two-line column headings, shows the metal tag (`[GOLD]`, `[SILVER]`), and renders each detail on its own line (Ref, HUID, Qty, Wastage Wt, Billable Wt, Labour(mode), Disc, Override Adj) in preview order.
  - Bottom section now matches the three-column preview layout: **Bank Details | QR Codes | Invoice Summary**, with a vector **Digital Bill QR** (points to `/bill/<token>.pdf`), summary rows styled like the preview (Grand Total bar, Paid, Balance Pending, status chip), and Declaration + Authorised Signatory (Bastliga One) aligned side-by-side above the footer.
  - Added `public/deity-logo-pdf.jpg` (360×432, ~70 KB) for lightweight PDF embedding; assets load from disk or the deployed origin.
  - Verified generated PDFs for the 3-item (`INV/APTS-02/002`) and 4-item (`INV/APTS-04/002`) invoices are **1 page A4** and ~198 KB.

### Files modified
- `api/bill.ts`, `ChangedItems.md`
- `public/deity-logo-pdf.jpg` (new, PDF-optimized deity artwork)

---

## Fix QR Bill Link (Live PDF Endpoint + Localhost QR URL) (2027-01-02)

- **Fixed scanned QR showing inaccessible page / 500 error**: inlined the embedded Bastliga One font data inside `api/bill.ts` so the Vercel serverless function bundles cleanly; the previous cross-folder import caused `FUNCTION_INVOCATION_FAILED` on `/bill/<token>.pdf`.
- **QR codes printed from localhost now use the deployed public URL** (`https://atps-kappa.vercel.app`) instead of `http://localhost:5173`, so phone scans work when printing while developing locally. Explicit Settings → Public Portal / LAN URL still overrides, and normal deployed/custom domains keep using their own origin.
- **Shrank the QR bill PDF from ~16 MB to well under 1 MB** for fast phone loading: the BIS hallmark logo is now embedded from a 480×480 print JPEG (`public/bis-hallmark-logo-print.jpg`) instead of the 2000×2000 PNG that jsPDF stored as 16 MB of raw pixels.
- Verified the live `/bill/<token>.pdf` endpoint returns `application/pdf` (HTTP 200) after deployment.

### Files modified
- `api/bill.ts`, `src/lib/domain/qr.ts`, `src/components/print/PrintModal.tsx`, `ChangedItems.md`
- `public/bis-hallmark-logo-print.jpg` (new, print/PDF-optimized hallmark logo)

---

## Receipt/Invoice Print Cleanup, Print Parity, Alignment & 4K Deity Artwork (2027-01-02)

- **Print now matches the on-screen preview exactly**: the print stylesheet no longer re-flows the sheet with `width: 100% + zoom` or print-only padding overrides. The sheet is locked to the same 210 mm design width as the preview and uniformly scaled (`zoom: 0.942857`) into the 198 mm printable area (A5 locked to 148 mm). Column widths, line wrapping, card positions and bottom-section alignment are now identical in screen preview and printed PDF (verified max relative drift ≈ 0.00015 of sheet width).
- **Fixed browser print output splitting the invoice like `error.pdf`**: removed the forced page break before item 4 and stopped the table footer from repeating the grand-total row on every printed page. Compacted the shared invoice/receipt layout (both screen and print together): tighter header/meta/table/summary/declaration spacing, narrower numeric table columns, wider description column, and a compact payment receipt. A 4-item invoice and the Payment Receipt each print as **1 page on both A4 and Letter paper** (Letter was what Microsoft Print to PDF produced), with all items, totals, bank/QR and declaration/signature/footer in the same order as the preview; longer invoices paginate naturally with the header repeated.
- **Cleaned item-row clutter while keeping billing detail**: removed `HUID: Nil`, `Qty: Nil`, and raw `Wastage(weight_grams): ₹...` placeholders; item metadata now shows meaningful values only (`Ref`, real `HUID`, `Qty > 0`, `Wastage Wt` when wastage weight > 0, `Disc > 0`, `Override Adj`). Each detail sits on its own line in order: `Ref` → `Wastage Wt` → `Billable Wt` → `Labour(mode)` so billable weight is separated below wastage weight and above labour cost. Mirrored in `src/lib/domain/pdfInvoice.ts` and `api/bill.ts`.
- **Aligned the printed GST invoice bottom section**: Bank Details, QR column and Invoice Summary share the same uppercase section label, top baseline and card styling; Bank Details uses a fixed label column; QR labels are single-line titles (`Digital Bill`, `Scan to Pay`, `Save Contact`); Declaration, authorised signatory and footer remain the final blocks of the sheet.
- **Signature font (`Bastliga One`) applied** to the signatory name on the GST invoice and Payment Receipt previews/print (local `@font-face`), and embedded into the jsPDF customer invoice and API bill PDFs (`src/lib/domain/bastligaFont.ts`).
- **Deity artwork on the left of the print header** for both GST Tax Invoice and Payment Receipt: transparent-background 4K (3200 × 3840) WebP (`public/deity-logo.webp`) on screen/preview, plus a white-composited print JPEG (`public/deity-logo-print.jpg`) used only in print so printed PDFs stay ~1 MB instead of embedding the 4K image at ~20 MB.

### Files modified
- `src/components/print/PrintModal.tsx`, `src/components/qr/QrCodeSvg.tsx`, `src/index.css`, `src/lib/domain/pdfInvoice.ts`, `api/bill.ts`
- `src/lib/domain/bastligaFont.ts` (embedded font data for jsPDF)
- `public/deity-logo.webp` (transparent background, 3200 × 3840), `public/deity-logo-print.jpg` (print-only), `public/fonts/BastligaOne-Regular.ttf`
- `ChangedItems.md`

---

## One-Page Print Layout for Invoices up to 3 Items (2027-01-01)

- Tightened printed invoice spacing in `src/components/print/PrintModal.tsx` with print-only padding/overflow overrides (header, customer block, item table wrapper, weight summary, amount in words, bank/totals section, declaration and footer).
- Added scoped print CSS in `src/index.css` for `.print-invoice-sheet`: compact table-cell padding and `zoom: 0.88` so the full GST invoice (items + totals + bank/QR + declaration + signature) fits on a single A4 page for up to 3 items.
- Longer invoices (4+ items) still paginate naturally to the next page; table headers repeat via the existing print engine.
- Verified with headless Chrome `Page.printToPDF` on a real invoice: **1–3 items → 1 page; 4–6 items → 2 pages** (emulated 3-item print height 1033 px vs 1077 px A4 content height).

---

## Full Functional, Logical, Calculation & Flow Bug Audit (2027-01-01)

### Calculation & billing fixes
- **Tax-inclusive pre-tax deductions (`valuation.ts`)**: documented and locked the intended rule — `preTaxDeduction` reduces the taxable base by the exact deduction amount and GST is recomputed; `invoiceDiscount` / `before_gst` exchange remain intentionally pre-tax. Added `baseAmountBeforeTax` to the line result so the manual override seeds from the same pre-tax base. Added regression test **TEST 9b** (11200 gross incl. 3% minus ₹1000 discount → taxable 9873.79, tax 296.21, total 10170). `masterGstEngine` 20/20 passing.
- **Billing (`BillingPage.tsx`)**: immediate receipt amount clamped to `inv.grandTotal`; responsible admin starts/resets blank; manual "Paid Now" stays synced without fighting automatic calculation; `before_gst` exchange shown as an informational note instead of a second post-GST deduction; consignee name/address, invoice date and party fields validated; per-line adjusted result passed consistently to `LineItemEditor`; quick-add customer duplicate warning surfaced via toast.
- **Print / PDF reconciliation (`PrintModal.tsx`, `pdfInvoice.ts`, `api/bill.ts`)**: removed the duplicated "Total Discount" negative row (discounts are already netted into `taxableSubtotal`); guarded the "Old Gold Exchange" deduction row to `after_gst` only (before-GST exchange is already inside taxable subtotal); receipt split-payment table now uses `receiptPaymentParts(receipt)` so legacy single-method receipts and normalized splits print identically.
- **Line items (`LineItemEditor.tsx`)**: changing metal resets rate to that metal's daily rate (including 0) and clears incompatible quality/purity/format/product linkage; applying a saved rate clears mismatched product; "No GST" forces `taxInclusive: false`.

### Ledger, accountability & permissions
- **Advance allocation (`CrmContext.tsx`)**: `allocateAdvanceToOutstanding` now recomputes receipt `allocatedAmount`, `previousBalance` and `remainingBalance` from the updated allocations so receipt snapshots stay consistent with invoice balances.
- **Settle Outstanding modal**: shows available unallocated advance credit and offers "Apply Advance Credit" via `allocateAdvanceToOutstanding`, reporting allocated amount/remaining due.
- **Permission enforcement (`CrmContext.tsx`)**: wired `hasPermission` checks across remaining mutators — customers (create/edit/notes/ratings/archive), products & inventory, daily and quality-wise metal rates, estimates, invoices, receipts, advance allocation, expenses, and QR token regenerate/revoke — with hook dependencies updated.
- **Owner escalation hardening (`storage.ts`)**: full-owner access is inferred only from immutable admin IDs `admin-01` / `admin-02`, never editable `displayName` / `username`. Normalization now safely defaults missing arrays/sequences and guards `paymentHandlers` so legacy/partial backups cannot crash load.
- **Admin UI (`AdminsPage.tsx`, `AppShell.tsx`)**: admin edit gated by `manage_admins`; permission-based nav/route gating with redirect; daily-rate notifications use effective rates; Change Password modal resets state on close; `updateSettings`, `updateAdminProfile`, `restoreBackup`, `mergeBackup` guarded by `manage_settings` (owner-only owner edits/grants).

### Flow, validation & UX fixes
- **Global search**: category counts report true matches before slicing; closing/selection clears search; product/estimate hits navigate to the correct page pre-filtered by the record number.
- **Products page**: bound missing `description` and `batchNumber` inputs (previously unbound/aliased); extended filtering to all searchable product fields with multi-word matching.
- **Estimates**: builder prefill resets all fields; estimate date and `validUntil >= estimateDate` validated; responsible admin persisted; conversion passes active admin; duplicate clears validity; builder honours global-search filter.
- **Expenses & audit**: expense date required and validated (`YYYY-MM-DD`, real date) in UI and `addExpense`; added Expenses option to audit log entity filter.
- **Customer portal & QR**: `isTokenValid` fails closed on malformed expiry dates (web + `api/bill.ts`); portal re-checks validity at download time, logs expired/revoked attempts, and re-evaluates live when the token expires or the tab regains focus; PDF link cleared when invalid.
- **Receipts & invoices**: modal/reason state resets cleanly; receipt date required and validated.
- **Rates & settings**: rate edit preserves `effectiveTime`; settings form resyncs with external updates and resets file input after restore, with confirmation before restore; `getActiveQrTokenForInvoice` validates token expiry.
- **UI primitives**: `SuggestInput` Escape closes only the dropdown without closing an enclosing Modal and keeps empty-state reachable; `Modal` ignores already-prevented Escape; search cleanup after suggestion selection.

### Files modified
- `src/lib/domain/valuation.ts`, `src/lib/domain/qr.ts`, `src/lib/domain/pdfInvoice.ts`, `src/lib/db/storage.ts`
- `src/context/CrmContext.tsx`, `api/bill.ts`
- `src/components/billing/LineItemEditor.tsx`, `src/components/customers/SettleOutstandingModal.tsx`, `src/components/print/PrintModal.tsx`, `src/components/search/GlobalSearchModal.tsx`, `src/components/layout/AppShell.tsx`, `src/components/ui/Primitives.tsx`, `src/components/ui/SuggestInput.tsx`, `src/components/customers/StarRating.tsx`
- `src/pages/BillingPage.tsx`, `EstimatesPage.tsx`, `ProductsPage.tsx`, `ExpensesPage.tsx`, `AuditLogsPage.tsx`, `CustomerPortalPage.tsx`, `SettingsPage.tsx`, `RatesPage.tsx`, `InvoicesPage.tsx`, `ReceiptsPage.tsx`, `AdminsPage.tsx`
- Tests: `src/lib/domain/__tests__/masterGstEngine.test.ts`, `src/lib/domain/__tests__/qr.test.ts`, `src/lib/db/__tests__/realtimeAndSecurity.test.ts`

### Tests executed
- `npx tsc --noEmit` — clean.
- `npm test -- --run` — **113/113 passing across 11 files** (added malformed-QR-expiry, owner-escalation, missing-array normalization, and tax-inclusive deduction regression tests).
- `npm run build` — production build succeeds (only the pre-existing chunk-size warning).

---

## Layout Architecture Fix: Stationary Sidebar, Sticky Summary & Aligned Line-Item Grid (2027-01-01)

### Root causes of the navigation and sticky-summary bugs
1. **Window scrolling with a `sticky` sidebar.** The shell had a full-height sidebar using `position: sticky` inside the window-scrolled document. Because the document (not the workspace) scrolled, the sidebar relied on sticky behavior rather than being a fixed shell column, and long invoice forms moved the whole page including the top bar.
2. **`html, body { overflow-x: hidden }` silently created a scroll container.** Setting `overflow-x: hidden` computes `overflow-y: auto` on `body`, which makes `body` a scroll container. This broke `position: sticky` for descendants (the sidebar and the summary panel) and produced double/nested window scrolling.
3. **Sticky summary inside a window-scrolled page with fixed height.** The Live GST Invoice Summary was a sticky child inside a window-scrolled page with a hard-coded height, so its offset did not account for the 60 px header, it could be clipped by ancestors, and it started below the fold on 768 px-high viewports because the rates card pushed the whole grid down.
4. **Narrower summary at small desktop widths.** The old 8/4 split left the summary too narrow between 1024 px and 1279 px (where the 4-column `xl` layout had not yet activated).
5. **Line-item fields used viewport breakpoints inside a non-full-width column.** Viewport media queries did not match the actual card width (sidebar + 2-column split), so labels wrapped, control heights differed, and fields were inconsistently aligned.

### CSS / layout changes
- **`src/index.css`**: `html, body { overflow-x: hidden }` → `overflow-x: clip`. Horizontal overflow is still clipped, but no scroll container is created on `body`, so sticky positioning is no longer broken.
- **`src/components/layout/AppShell.tsx`** — new application shell = **Sidebar + (Header + Scrollable Invoice Workspace)**:
  - Root: `h-dvh w-full overflow-hidden flex bg-canvas text-ink` (no window/body scrolling).
  - Desktop sidebar: `no-print hidden lg:flex flex-col shrink-0 h-full min-h-0` (no `sticky`). Nav links scroll internally (`flex-1 min-h-0 overflow-y-auto overscroll-contain`); collapse toggle and collapsed 68 px state preserved.
  - Main area: `flex-1 min-w-0 min-h-0 flex flex-col`.
  - Header: `shrink-0 z-30 h-[60px]` (outside the scroll region, no `sticky` needed).
  - New **sole page scroll container**: `#app-main-scroll` (`flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain`) wrapping `<main>`; main padding adjusted to `lg:px-8 lg:pt-5 lg:pb-8` so the summary has comfortable clearance under the header.
- **`src/pages/BillingPage.tsx`**:
  - Right summary is the grid item itself (`<aside aria-label="Live GST Invoice Summary">`) with `lg:sticky lg:top-4 lg:self-start lg:col-span-5 xl:col-span-4`, `max-h-[calc(100dvh-60px-4.5rem)]`, hidden below `lg`. Its nearest scroll container is `#app-main-scroll`, so `top-4` pins 16 px below the 60 px header; its middle body scrolls internally only if taller (`flex-1 min-h-0 overflow-y-auto`), while Settlement/Issue stays pinned at the bottom.
  - Grid split changed to left `lg:col-span-7 xl:col-span-8`, right `lg:col-span-5 xl:col-span-4` for a readable summary at 1024 px.
  - **Daily Gold & Silver Rates card + Rates Manager link moved into the left form column** (instead of spanning full width above the grid). The grid now starts right below the page title (~161 px), so the entire summary is visible from the first screen at 1024×768 and 1366×768 without waiting for a scroll. `DailyRatesCard` compact form uses a named container query (`@container/daily`, `@md/daily:grid-cols-[1fr_1fr_auto]`) so inputs/buttons reflow when the left column is narrow.
  - Customer & Supply Details grid converted to container queries (`@container/customer`: 1 col mobile, 2 cols ≥320 px, 3 cols ≥512 px) so selects and dates are no longer truncated at 1024 px.
  - **Collect Payment Receipt Now** card moved from the right column into the left form column (Payment Details), keeping all fields and logic; the right column now contains only the summary.
  - Shared JSX for summary sections/header/settlement reused by both the desktop panel and mobile breakdown.
  - Summary information hierarchy follows the required structure: **Weight Summary** (Gross, Stone, Net, Wastage if any, Billable, metal split), **Valuation** (Metal Value + conditional wastage/labour/stone/other/discounts), **GST Summary** (Taxable Subtotal, CGST/SGST or IGST, Total GST, Round Off), **Settlement** (Grand Total prominent, amount in words, Old Gold Exchange Credit, Advance on account, Paid Now, Balance Payable, Issue action). No cards inside cards.
  - GST messaging fixed: badge shows **No Taxable Items** when no taxable value; **GST Excluded** only when taxable value exists and tax is zero; the “Add a jewellery item to compute GST.” note appears for empty bills and no misleading “GST excluded — CGST/SGST are ₹0.00” message is shown when there are no taxable items.
  - **Mobile/tablet (<lg)**: compact fixed bottom total bar (`no-print lg:hidden fixed inset-x-0 bottom-0 z-40`) showing Grand Total, Balance Payable and a Breakdown toggle. The expanded panel (`#mobile-summary-breakdown`, max 72dvh) reuses the same Weight/Valuation/GST/Settlement content in a single continuous internal scroll area with the Issue button included and collapses back to the bar. Page root adds `pb-24 lg:pb-0` (96 px) so the collapsed bar never covers the last inputs/actions at max scroll. Tablet 768×1024 keeps summary access through this bar.
- **All calculation formulas unchanged**: `src/lib/domain/valuation.ts` and its paise-safe GST engine remain the single source of truth.

### Line-item field alignment & progressive disclosure (`src/components/billing/LineItemEditor.tsx`)
- Root card uses `@container`; fields are arranged with **Tailwind v4 container queries** (not viewport breakpoints) in three labelled groups on a 12-column grid:
  - **Item Information**: Description (`col-span-12 @lg:col-span-4`), Metal / Quality-Purity / HSN / HUID+Qty (`col-span-6 @lg:col-span-2`).
  - **Weight & Valuation**: Gross, Stone, Net, Billable, Rate/g, Metal Value — six fields `col-span-6 @md:col-span-4 @xl:col-span-2`.
  - **Charges & Tax**: Wastage/KDM, Labour/Making, Stone Charges, Other Charges, Item Discount, GST % / Mode — same 6-field responsive grid.
- All controls share `h-9` height (combined inner selects are compact within a bordered composite group), labels shortened with full helper text moved to `title` tooltips, calculated boxes (`Net Wt`, `Billable Wt`, `Metal Value`) use the same height, and row gaps/heights are uniform.
- Wastage/KDM and Labour/Making use compact composite controls (mode select + value input); GST uses composite rate input + mode select.
- Manual combined override moved into progressive disclosure `<details>` labelled “Advanced: manual combined override” — all underlying inputs preserved.
- Header item selector, saved-rate selector, move/duplicate/delete actions preserved.

### Actual browser verification (Chromium DevTools, real app at `localhost:5173`, 3 items filled and live gold rate edited)
Measured after final code (three items: Gold Necklace 22K, Gold Ring 18K, Silver Payal):
| Viewport | Sidebar | Summary (pinned after scroll) | Horizontal overflow | Labels wrapping | Line-item control heights |
|---|---|---|---|---|---|
| 1920×1080 | `lg` aside top 0 / bottom 1080, stationary at every scroll step (`navTop = 0`) | sticky; 76→660 within 1080; initial in-flow 161→744 fully visible | none (doc/body/main `scrollWidth == clientWidth`) | 0 wrapped (all 16 px) | 36 px outer (34 px inner composite selects) |
| 1440×900 | top 0 / bottom 900, stationary; collapse 248→68 px and back with no overflow | sticky; 76→660; initial 161→744 fully visible | none | 0 | 36 / 34 |
| 1366×768 | top 0 / bottom 768, stationary | sticky; 76→673; initial 161→758 fully visible; Settlement footer pinned during internal scroll test | none | 0 | 36 / 34 |
| 1024×768 | `lg` aside visible, top 0 / bottom 768, stationary | sticky; 76→673; initial 161→758 fully visible; 5/7 split gives readable summary | none | 0 | 36 / 34 |
| 768×1024 | sidebar hidden (mobile drawer); no page overflow | desktop aside hidden; bottom total bar visible (top 969) | none | 0 | 36 / 34 |
| 390×844 | sidebar hidden (drawer) | bottom bar at top 789/844; expanded breakdown top 206→789 (583 px) showing Weight/Valuation/GST/Settlement + Issue button, scrollable and collapsible | none | 0 | 36 / 34 |

Additional verifications:
- **Sticky/shell measurements**: at all four desktop viewports the sidebar `getBoundingClientRect().top` stayed `0` and the header stayed `60 px` tall while `#app-main-scroll` was scrolled through 0/30/60/100% of its height; `window.scrollY` stayed `0` (no nested page scroll). At 1366 and 1024 the summary `top` stayed `76` (16 px below header) even at maximum scroll; no summary internal overflow was needed at these viewports (`bodyClientH == bodyScrollH`), and the footer stayed pinned in the forced-scroll check.
- **Live rate update**: changing first item’s Rate/g from 7200 → 8500 updated Grand Total ₹1,26,642.00 → ₹1,41,705.00 on desktop and updated the mobile total bar on 390 px; restored to 7200 after test.
- **Empty state**: no-taxable summary showed `No Taxable Items`, “Add a jewellery item to compute GST.”, Balance Payable ₹0.00, and no false “GST excluded” messaging; desktop bar hidden.
- **Mobile clearance**: at 390×844 max scroll the bottom bar (top 789) does not cover any inputs/buttons; page 96 px bottom padding leaves clearance for the last card. Expanded breakdown sections: WEIGHT SUMMARY, VALUATION, GST SUMMARY, SETTLEMENT; Issue button present; collapses cleanly.
- **Print overlay**: issued invoice `INV/APTS-03/002` opened the print overlay correctly with the new shell on desktop (1440×900, sheet 794×1193 px, full height inside overlay) and mobile (390×844); overlay scrolls without horizontal overflow.
- Screenshots saved of initial and mid-scroll desktop views (1366, 1440, 1024), tablet (768), mobile collapsed/expanded (390) and print modal.

### Files modified this round (commit `c789b7a`)
- `src/components/layout/AppShell.tsx` — fixed-viewport shell, stationary sidebar, fixed header, `#app-main-scroll` workspace scroll region.
- `src/pages/BillingPage.tsx` — sticky grid aside, shared summary hierarchy, moved rates/customer/payment cards, mobile bottom bar + expandable breakdown, container-responsive customer card, GST/excluded messaging.
- `src/components/billing/LineItemEditor.tsx` — container-query 12-col line-item grid, consistent heights, compact composite charge controls, advanced override disclosure.
- `src/components/rates/DailyRatesCard.tsx` — compact named-container form layout, shorter compact labels.
- `src/index.css` — `overflow-x: clip` on html/body.

### Tests executed
- `npx tsc --noEmit` — clean.
- `npm test -- --run` — **109/109 passing across 11 files**.
- `npm run build` — production build succeeds (only the pre-existing chunk-size warning).
- Browser checks as listed in the verification table above.

---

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
