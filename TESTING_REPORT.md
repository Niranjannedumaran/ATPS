# TESTING_REPORT.md — R.JewelleryShopCRM (APTS JEWELLERS)

## Automated Unit Tests (`npm run test` — Vitest v3.2.7)

- **Total**: `25 / 25` tests passing across `3` test files (`55ms`).

1. **`src/lib/domain/__tests__/domain.test.ts` (15 passed)**
   - Paise-safe arithmetic, round-off, Indian number-to-words
   - Jewellery valuation engine (reference ₹1,33,000 example, negative/excess stone rejection, % wastage, per-gram labour, IGST, manual combined override, tax-inclusive, old gold exchange)
   - GSTIN/PAN validation, PAN ₹2,00,000 threshold reminder
   - Split payment exact-sum check, invoice balance statuses, mandatory responsible admin check
2. **`src/lib/domain/__tests__/purity.test.ts` (5 passed)**
   - Full gold (`9K / 375`–`999.9`) & silver (`800`–`999`) presets
   - Standard coin/bar weight presets (`0.5g`–`100g`)
   - Verbatim preservation of ambiguous `"906"` custom entry
   - Independent customer code (`APTS-01`) & item reference (`APTS-005`) formatting
3. **`src/lib/domain/__tests__/qr.test.ts` (5 passed)**
   - Unique, unpredictable opaque QR tokens
   - Zero PII embedded in Digital Invoice QR URL
   - Active / revoked / expired token enforcement
   - Phone number masking (`******1474`) before OTP verification
   - Separate UPI Payment URI and Shop Contact vCard QR payload generation

## Endpoint & Build Verification
- `http://localhost:5173/health`: Verified `HTTP/1.1 200 OK` JSON response.
- `npx tsc --noEmit`: Verified with build task.
- `npm run build`: Verified cleanly.
