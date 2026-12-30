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
- Daily rate editing/deletion, expiry, rate deletion, and receipts with manual rates are all captured in the audit log.

## 8. Inventory Ledger Rule
- Stock changes are always recorded as immutable `inventory_movements` entries (`stock_in`, `sale`, `return`, `exchange`, `adjustment`).
- Editing an invoice does **not** double-deduct stock. Only newly added/removed quantities produce adjustment deltas.

## 9. Clear / Settle Outstanding Rule
- Customers, invoices, invoice history, and the Outstanding report each provide a **Clear / Settle** action that records a full-payment, audited receipt.
- Settlement covers either a single selected invoice or every open issued invoice for the customer; allocations are computed in paise and equal the exact total balance so no dues or rounding differences remain.
- A Responsible Admin (Admin 01-04) must be manually selected before the settlement receipt can be saved. The generated receipt is linked to the customer and invoices, updates invoice balances atomically, and appears in the customer timeline and audit log.
- Paid, cancelled, other-customer, or non-existent invoices cannot be settled.

## 10. Visual Analytics & Input Rules
- Dashboards, reports, customer profiles, and inventory use live data charts: invoice payment status, metal-wise sales mix, top outstanding customers, daily sales vs collections, purity/metal sales, HSN tax mix, admin collections vs sales, collections by payment method, customer purchases vs payments, and stock by category. Empty data states are shown explicitly.
- Numeric inputs clear to blank/zero without forcing a minimum. Invalid or negative values are preserved in editing so validation surfaces a visible error instead of silently coercing them to zero (blank always clears to 0).
- Billing and estimate builders allow removing any line item, including the last one, and show an explicit empty state with an Add Item action; documents with zero line items cannot be saved.
- New billing drafts from a customer reset the customer, date, place of supply, consignee, exchange, payment and quick-customer inputs so no stale values carry across sessions.
