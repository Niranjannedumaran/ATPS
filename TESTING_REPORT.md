# TESTING_REPORT.md — R.JewelleryShopCRM (APTS JEWELLERS)

## Automated Unit Tests (`npm run test` — Vitest v3.2.7)

- **Total**: `44 / 44` tests passing across `6` test files.

1. **`src/lib/domain/__tests__/domain.test.ts` (22 passed)**
   - Paise-safe arithmetic, round-off, Indian number-to-words
   - Jewellery valuation engine (reference ₹11,33,000 example, negative/excess stone rejection, % wastage, per-gram labour, IGST, manual combined override, tax-inclusive, old gold exchange)
   - GSTIN/PAN validation, PAN ₹2,00,000 threshold reminder
   - Split payment exact-sum check, invoice balance statuses, mandatory responsible admin check
2. **`src/lib/domain/__tests__/dailyRates.test.ts` (5 passed)**
   - Daily gold/silver rate validation, date-based expiry to default, undated legacy rates treated as expired
3. **`src/lib/domain/__tests__/invoice-detailed.test.ts` (2 passed)**
   - Detailed invoice totals, discount/exchange allocation and paise reconciliation
4. **`src/lib/domain/__tests__/purity.test.ts` (5 passed)**
   - Full gold (`9K / 375`–`999.9`) & silver (`800`–`999`) presets
   - Standard coin/bar weight presets (`0.5g`–`100g`)
   - Verbatim preservation of ambiguous `"906"` custom entry
   - Independent customer code (`APTS-01`) & item reference (`APTS-005`) formatting
5. **`src/lib/domain/__tests__/qr.test.ts` (5 passed)**
   - Unique, unpredictable opaque QR tokens
   - Zero PII embedded in Digital Invoice QR URL
   - Active / revoked / expired token enforcement
   - Phone number masking before portal display
   - Separate UPI Payment URI and Shop Contact vCard QR payload generation
6. **`src/lib/db/__tests__/realtimeAndSecurity.test.ts` (5 passed)**
   - Realtime workspace timestamp ordering (newer-wins, equal/older ignored)
   - Default admin passwords stored as salted SHA-256 hashes (never plaintext)
   - First-run password verification against hashes
   - Legacy plaintext / missing default password normalization

## Endpoint & Build Verification
- `http://localhost:5173/health`: Verified `HTTP/1.1 200 OK` JSON response.
- `npx tsc --noEmit`: Passed.
- `npm test -- --run`: `44 / 44` passed across 6 files.
- `npm run build`: Passed cleanly.
