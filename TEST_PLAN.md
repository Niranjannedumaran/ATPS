# TEST_PLAN.md — R.JewelleryShopCRM

## 1. Automated Unit Tests (`vitest`)

### Money & Number-to-Words (`src/lib/domain/__tests__/money.test.ts`)
- Exact paise conversion (no floating-point errors like `0.1 + 0.2`)
- Indian currency formatting (`₹1,33,000.00`, `₹12,34,56,789.50`)
- Number to words: zero, thousands, lakhs, crores, paise, negative adjustments

### Jewellery Valuation & GST Engine (`src/lib/domain/__tests__/valuation.test.ts`)
1. Net weight = Gross weight - Stone weight
2. Negative gross/stone weight rejection & stone > gross rejection
3. Gold value = Net weight × rate per gram
4. Wastage flat INR mode
5. Wastage percentage mode
6. Labour flat INR mode
7. Labour percentage mode
8. Labour per gram mode
9. Item & invoice discounts
10. Manual combined-charge override preserving original breakdown & recording adjustment
11. Prompt reference calculation (10g @ ₹12,000 = ₹1,20,000 + ₹8,000 + ₹3,000 + ₹2,000 = ₹1,33,000)
12. Multiple line items aggregation
13. Intra-state CGST + SGST split (including odd-paise rounding)
14. Inter-state IGST calculation
15. Tax-inclusive back-calculation
16. Old gold exchange (`before_gst` and `after_gst`)
17. Round-off to nearest rupee
18. GSTIN format validation & PAN threshold check

### Payments, Admin & Backup (`src/lib/domain/__tests__/payments.test.ts`)
- Split payment sum validation (exact match required)
- Partial, full, and overpaid balance calculation
- Cancelled receipt reversal excludes amount from paid total
- Responsible admin mandatory check on receipts
- Creator vs responsible admin separation
- Backup JSON export schema validation & checksum verification

## 2. Build & Runtime Verification
- `npm run test` (Vitest) — 100% pass
- `npx tsc --noEmit` — Zero TypeScript errors
- `npm run build` — Clean Vite production bundle

## 3. Manual / Browser End-to-End Scenarios
1. Initial boot loads APTS Jewellers settings, 4 configurable admins (`Admin 01`–`04`), categories — zero fake sales/invoices.
2. Add daily gold rate (22K/916), verify rate history recorded.
3. Add customer, verify duplicate phone warning works, open Customer Detail page.
4. Add product, click `Move to Estimate`, create estimate, convert estimate to invoice, confirm exact rates preserved.
5. Update gold rate tomorrow, verify yesterday's invoice totals did NOT change.
6. Attempt to save receipt without selecting Admin 01–04 → blocked with clear validation error.
7. Save split payment receipt (Cash + UPI) with Admin 02 selected → verify invoice balance updated & Admin 02 report reflects it.
8. Cancel receipt with reason → verify reversal record created & invoice balance restored.
9. Export JSON backup, inspect schema, test preview/merge import.
10. Verify A4 print preview layout for both GST Invoice and Receipt.
