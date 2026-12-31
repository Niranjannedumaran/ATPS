# BUSINESS_RULES.md — R.JewelleryShopCRM

## 1. Financial Precision
- All currency arithmetic converts rupees to **integer paise** (`1 INR = 100 paise`) before multiplication/addition/tax/round-off, avoiding IEEE 754 floating-point drift.
- Weights are stored in grams with up to **3 decimal places** (milligrams, integer mg internally during calculation where needed).

## 2. Jewellery Valuation Rules
- **No silent defaults**: The system never silently assumes gold quality, wastage, or labour values for an invoice line item. Users may pick from the catalogue or enter manually.
- **Net Weight**:
  `Net Weight = Gross Weight - Stone Weight`
  - Gross weight ≥ 0
  - Stone weight ≥ 0
  - Stone weight ≤ Gross weight
  - Net weight ≥ 0
- **Gold / Metal Value**:
  `Metal Value = Net Weight × Rate per gram for the stated quality`
  - The rate per gram is already the price for the stated quality (e.g., the saved `22K / 916 Gold` rate is the 22K rate). Purity / quality is preserved as descriptive metadata and is **not** multiplied again — applying 91.6% to an already-22K rate would underbill by 8.4%.
  - Rate must be > 0 when net weight > 0 (unless a manual combined override is enabled).
- **Wastage Input Modes**:
  - `flat`: Flat INR amount (e.g., KDM/wastage ₹15,000 from APTS legacy bill)
  - `percent_gold`: Percentage of Metal Value
  - `percent_weight`: Percentage of Net Weight converted into wastage weight and billed at rate/g
  - `per_gram`: INR per gram × Net Weight
  - `weight_grams`: Wastage weight in grams added to Net Weight and billed at rate/g
- **Net Weight + Wastage Weight**:
  - `Billable Weight = Net Weight + Wastage Weight` (wastage weight is non-zero only for `percent_weight` and `weight_grams` modes).
  - For weight-based wastage modes, total metal charge = `(Net Weight + Wastage Weight) × Rate per gram`, shown explicitly as Metal Value + Wastage.
- **Labour Input Modes**:
  - `flat`: Fixed INR amount
  - `percent_gold`: Percentage of Metal Value
  - `per_gram`: INR per gram × Net Weight
- **Combined Taxable Value**:
  `Taxable Value = Metal Value + Wastage + Labour + Stone Charges + Other Charges - Discount`
- **Manual Combined-Charge Override**:
  - Operator may enable override to enter an agreed combined taxable amount.
  - Original breakdown components are **preserved**; the delta is stored in `override_adjustment`.

## 3. GST Rules
- Tax classification & rate are **configurable per item and tax category** (never hardcoded universally as 3%). Common Indian jewellery defaults (3% for gold/silver articles, 18% for standalone repair/service) are editable.
- **Intra-state** (`supplier.stateCode === placeOfSupplyCode`): Split evenly into **CGST + SGST**.
- **Inter-state** (`supplier.stateCode !== placeOfSupplyCode`): Apply **IGST**.
- Supports both **tax-exclusive** and **tax-inclusive** line items.
- Each line has an explicit GST mode: **GST Extra** (tax added on top), **GST Incl** (tax extracted from the entered price), or **No GST** (rate `0`). The Billing summary also has **Default n%** and **Exclude GST (0%)** actions that apply one rate to every line. When GST is excluded, CGST/SGST/IGST and Total GST are exactly `₹0.00`, the Grand Total drops by the tax amount, and a green "GST excluded" confirmation is shown.
- The Billing **Live GST Invoice Summary** keeps the Taxable → CGST/SGST (or IGST) → Total GST → Grand Total block pinned (sticky footer inside the capped, independently scrollable summary panel) so it stays visible while editing long bills. Effective per-split rates are shown next to CGST/SGST/IGST.
- **Old Gold Exchange**:
  - Configurable treatment: `after_gst` (deducted from grand total after GST) or `before_gst` (reduces taxable value before GST). Explicit and visible on invoice.
  - Pre-GST deductions (invoice discount + before-GST exchange) cannot exceed the taxable subtotal; item-level taxable values, taxes, and line totals are recalculated proportionally so item totals always reconcile to the invoice.
- **PAN Threshold Compliance Warning**:
  - Configurable threshold (default `₹2,00,000`). Shows a non-blocking compliance reminder if the invoice exceeds the threshold and customer PAN is blank.
- **Per-Customer Document Numbering**:
  - Each customer has independent monotonic counters for Order / Ref No, Estimate, Invoice and Receipt.
  - Format: `PREFIX/CUSTOMER_CODE/SEQ` (e.g., `ORD/APTS-01/001`, `EST/APTS-01/001`, `INV/APTS-01/001`, `RCP/APTS-01/001`), never reused after cancellation.
  - Customer line items receive unique per-customer item refs (e.g., `APTS-01-001`) that carry from an estimate into its converted invoice.
  - Invoice numbers stay within the GST 16-character cap; sequence padding shrinks and the customer code compacts only when needed. Existing historical numbers are preserved and new sequences continue after the highest number already issued for that customer.
  - Expenses are shop-level (not customer-specific) and remain globally sequential as `EXP/26-27/0001`.
  - Manual Order / Ref No overrides are accepted only when unique across all invoices.

## 4. Rate Snapshot & Daily Rate Lifecycle Rule
- **Daily gold & silver rates** (`dailyGoldRate`, `dailySilverRate`, `dailyRateDate`):
  - Editable and deletable at any time on the day they were saved.
  - Valid **only** for the date they were saved. From the next day they automatically expire (stored values reset to the default `0 / Not set`, and calculations treat them as `0`).
  - New billing/estimate line items auto-fill the matching metal's active rate for today (gold items use gold rate, silver items use silver rate; non-gold/silver metals start at 0).
  - Updating or deleting today's rate never alters already-saved estimates, invoices, or receipts.
- **Quality-wise saved rates** (`metal_rates`): each quality (24K, 22K/916, 18K, Silver, etc.) has its own editable/deletable rate and immutable history ledger. Deleting an active rate removes it from selection but preserves history and past invoices.
- **Manual admin override**: any line item can always accept a manually typed rate; receipts can additionally record an optional manual gold/silver rate note for that receipt without changing daily rates.
- Selecting a daily or saved rate copies its value into the estimate/invoice item (snapshot).
- Future updates to `metal_rates` or daily rates never modify past estimates or invoices.

## 5. Estimate Conversion Rule
- Converting an estimate to an invoice preserves the original estimate (`status = 'converted'`, linked `converted_invoice_id`) and copies exact snapshotted rates, qualities, wastage, labour, and discounts.

## 6. Four-Administrator Accountability Rule
- Four configurable administrator profiles exist: `Admin 01`, `Admin 02`, `Admin 03`, `Admin 04` (editable display names & details).
- **`created_by`** = logged-in user performing the action.
- **`responsible_admin_id`** = manually selected administrator responsible for the transaction/receipt.
- **Mandatory on Receipts**: A receipt **cannot** be saved unless the operator explicitly selects one of the four administrators (no auto-default!).
- Admin attribution on a receipt is permanent and unaffected if another admin later edits the customer or invoice.

## 7. Receipts, Split Payments & Balances
- Sum of split payment components must equal the receipt `amount_received` (within 0 paise tolerance).
- **Customer Invoice Balance**:
  `Outstanding = Invoice Grand Total - Sum(Valid Allocated Receipts) - Exchange/Credit Adjustments`
- Cancelled receipts are never deleted; they create a `payment_reversals` record and restore the invoice balance atomically.
- Payment statuses: `unpaid`, `partially_paid`, `paid`, `overpaid`.
- Invoice allocations must reference an issued invoice of the same customer and cannot exceed its current balance due.
- Receipts may optionally store admin-entered manual gold/silver rates and a note; these are recorded on the receipt/print only and do not mutate daily rates or invoice valuations.
- Receipt balance snapshots are **customer-level**: `previousBalance` is the sum of all open issued-invoice balances before the receipt, and `remainingBalance` subtracts the total **allocated** amount (not unallocated advance). `allocatedAmount` records the sum of allocations; any excess received is advance credit.
- Daily rate editing/deletion, expiry, rate deletion, and receipts with manual rates are all captured in the audit log.

## 8. Inventory Ledger Rule
- Stock changes are always recorded as immutable `inventory_movements` entries (`stock_in`, `sale`, `return`, `exchange`, `adjustment`).
- Editing an invoice does **not** double-deduct stock. Only newly added/removed quantities produce adjustment deltas.

## 9. Clear / Settle Outstanding Rule (Full & Partial)
- Customers, invoices, invoice history, and the Outstanding report each provide a **Settle** action that records an audited receipt. The modal supports two modes:
  - **Full Settlement** — clears either one selected invoice or every open issued invoice for the customer; allocations equal the exact total balance so no dues or rounding differences remain.
  - **Partial Payment** — the admin enters any positive amount up to the targeted outstanding. The amount is allocated **oldest invoice first** (by invoice date, then original order), partially paying the oldest bill before moving to the next. The modal shows a live per-invoice allocation preview, total allocated, invoice count and remaining due.
- Allocation math is integer-paise safe (`computeSettlementAllocations`). Zero, negative, non-finite, or above-outstanding amounts are rejected before a receipt is created.
- A Responsible Admin (Admin 01-04) must be manually selected before the settlement receipt can be saved. The generated receipt is linked to the customer and invoices (one allocation row per bill), updates invoice balances atomically, and appears in the customer timeline and audit log.
- Paid, cancelled, other-customer, or non-existent invoices cannot be settled. A partial settlement leaves untouched/partially-paid invoices open with reduced balances.

## 9A. Customer Quality Star Ratings
- Admins assign two independent 1–5 star dimensions per customer: **Loyalty** (repeat business/trust) and **Behaviour** (conduct/cooperation/payment discipline). `0`/blank means **Unrated**; clicking a lit star again clears it.
- Star values are normalized to integers 0–5 on save and on backup restore; invalid values are rejected by central validation (`validateCustomerProfile` / `validateStarPatch`). The legacy free-text `ratingStatus` (Excellent/Good/Normal) is preserved unchanged.
- Customers list supports quality filtering (VIP 4.5+, Good 3.5+, Average/Watch, Rated, Unrated) and sorting by quality score; CSV export includes both star columns and the quality tier. Customer Detail allows inline editing and logs a `rating_updated` timeline event plus an audit entry.
- Quality score is the average of the dimensions actually rated; unrated customers sort below all rated customers.

## 10. Visual Analytics & Input Rules
- Dashboards, reports, customer profiles, and inventory use live data charts: invoice payment status, metal-wise sales mix, top outstanding customers, daily sales vs collections, purity/metal sales, HSN tax mix, admin collections vs sales, collections by payment method, customer purchases vs payments, and stock by category. Empty data states are shown explicitly.
- Numeric inputs clear to blank/zero without forcing a minimum. Invalid or negative values are preserved in editing so validation surfaces a visible error instead of silently coercing them to zero (blank always clears to 0).
- Billing and estimate builders allow removing any line item, including the last one, and show an explicit empty state with an Add Item action; documents with zero line items cannot be saved.
- New billing drafts from a customer reset the customer, date, place of supply, consignee, exchange, payment and quick-customer inputs so no stale values carry across sessions.

## 11. Audit Hardening & Data-Integrity Rules
- **Advance / on-account credit is never lost.** A receipt's unallocated amount (`amountReceived − Σallocations`) is advance credit. Customer Detail provides **Adjust Advance Against Dues**, which allocates existing advance receipts to open invoices oldest-first (oldest advance receipt first), merges allocations per invoice, recomputes balances, and writes timeline + audit entries. New settlement money and existing advance are separate operations.
- **Invoices with valid receipts cannot be cancelled.** Reverse/cancel the linked receipts first; cancellation then zeroes stale paid snapshots and releases the source estimate back to `approved` (clearing its conversion link) so the quotation can be corrected and re-converted.
- **Backup merge/restore reconciles money.** After merging or restoring, every invoice's `paidAmount`, `balanceDue`, `overpaidAmount` and `paymentStatus` are recomputed from valid receipts (`recomputeInvoiceBalances`), so stale invoice snapshots can't survive newer receipts. Merges also preserve `qrTokens` and `qrAccessLogs`.
- **Inventory cannot go negative.** Manual out-movements exceeding on-hand quantity are rejected; invoice-sale ledger quantity is clamped to actual available stock so the movement ledger always reconciles with catalogue stock.
- **Line discount cannot exceed line value** (metal + wastage + labour + stone + other); oversized discounts are rejected instead of being floored while still reported in full.
- **Billing "Collect Now" rejects amounts above the invoice total**; excess payment should be recorded as an advance receipt.
- **CSV exports neutralize formula injection** (`= + - @` and leading tab/CR on non-numeric text) and `exportToCsv` returns whether a file was produced so the UI never shows a success toast for an empty export.
- **Dashboard date windows use local dates** (not UTC `toISOString()`), preventing the early-morning IST off-by-one that leaked the previous day/month.
- **GST document numbers never truncate the sequence segment** when compacting long prefixes/codes, so consecutive numbers stay unique; document prefix inputs are capped at 6 characters.
- **Receipt search null-guards** legacy/merged snapshot names; the Reports date range is explicitly scoped to Sales/Collections (the Outstanding tab is live as-of-today); the PAID invoice filter includes overpaid invoices.
- **Settings form re-syncs after Restore** so a later Save cannot clobber restored shop/GST/bank/numbering configuration; Expense and Inventory movement forms fully reset after save/open.

## 11A. Completion-State UI
- Every completed state is visually explicit: paid/settled invoices get a green tint, **Done/Settled** pill and a green **PAID** stamp on the printed invoice; fully allocated receipts get a **Fully Allocated / Settled** badge and a **SETTLED** stamp; converted estimates get a green check, row tint and a one-click **Invoice** view; cancelled/reversed records are dimmed with a struck-through number and a **CANCELLED/REVERSED** stamp.
- Partial payments show amber **Partial / Part Allocated** states; unallocated receipt money is labelled **Advance / On-Account**; archived customers are dimmed and fully-settled customers show a **Settled** pill.
- Customer follow-ups have an optional due date, **Overdue / Due today / Due** badges, and a click-to-complete checkbox; completed follow-ups are struck through, dimmed and timestamped (and can be reopened).

## 12. Administrator Access
- **Father (Admin 01) and Rishi (Admin 02) are full owner accounts** with every permission (`view, create, edit, delete, cancel, export, manage_settings, manage_admins`). The owner role bypasses permission checks.
- The full-access grant is enforced on data normalization for the Father/Rishi identities (id `admin-01`/`admin-02`, username or name `father`/`rishi`), so existing cloud/local workspaces receive it automatically; Wife and Jeeva retain their configured roles.

## 13. Browser Session Cache (15 minutes)
- Login creates a cached session in `localStorage` containing only `{ adminId, lastActivityAt }` — never a password or token.
- The session stays valid for **15 minutes after the last activity**. Click, key, scroll and touch events slide the expiry (writes throttled to once per 20 s); `pagehide`/`beforeunload` flush the exit time, so closing the tab/browser allows re-entry without logging in again for up to 15 minutes.
- A 15-second expiry check plus a visibility/focus check logs the admin out once the window passes 15 minutes; an expired or malformed cache is deleted. Manual **Logout** clears the cache immediately, and logging out in one tab logs out all open tabs via the `storage` event.
- A restored session is rejected if its administrator no longer exists or is inactive. Legacy `sessionStorage` logins are migrated once into the cached session.
