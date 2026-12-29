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
- **Gold Value**:
  `Gold Value = Net Weight × Manually Entered Gold Rate per gram`
- **Wastage Input Modes**:
  - `flat`: Flat INR amount (e.g., KDM/wastage ₹15,000 from APTS legacy bill)
  - `percent_gold`: Percentage of Gold Value
  - `percent_weight`: Equivalent weight percentage × rate (optional)
- **Labour Input Modes**:
  - `flat`: Fixed INR amount
  - `percent_gold`: Percentage of Gold Value
  - `per_gram`: INR per gram × Net Weight
- **Combined Taxable Value**:
  `Taxable Value = Gold Value + Wastage + Labour + Stone Charges + Other Charges - Discount`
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
- **PAN Threshold Compliance Warning**:
  - Configurable threshold (default `₹2,00,000`). Shows a non-blocking compliance reminder if the invoice exceeds the threshold and customer PAN is blank.
- **Invoice Numbering**:
  - Format: `INV/26-27/0001` (max 16 chars, financial-year sequential, never reused after cancellation).

## 4. Rate Snapshot Rule
- Selecting a daily or historical rate copies its value into the estimate/invoice item.
- Future updates to `metal_rates` never modify past estimates or invoices.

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

## 8. Inventory Ledger Rule
- Stock changes are always recorded as immutable `inventory_movements` entries (`stock_in`, `sale`, `return`, `exchange`, `adjustment`).
- Editing an invoice does **not** double-deduct stock. Only newly added/removed quantities produce adjustment deltas.
