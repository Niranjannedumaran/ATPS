# CHANGED_ITEMS.md — R.JewelleryShopCRM (APTS JEWELLERS)

## Latest Phase: Premium GST Invoice + Secure Digital Customer QR System

### New Files Added
- `src/lib/domain/qr.ts` — Cryptographically random opaque token generator (`generateOpaqueQrToken`), zero-PII portal URL builder (`buildDigitalInvoiceQrUrl`), compliant UPI payment URI builder (`buildUpiPaymentUri`), vCard 3.0 builder (`buildShopVCard`), phone masking, and expiry/revocation validation.
- `src/components/qr/QrCodeSvg.tsx` — Offline vector-scannable SVG QR renderer powered by `qrcode`.
- `src/pages/CustomerPortalPage.tsx` — Mobile-first `/#/portal/<token>` customer portal with OTP verification gate, strict customer record isolation, PDF download/print, share link, purchase history, receipts, and profile completion.
- `supabase/migrations/003_qr_portal_tokens.sql` — PostgreSQL schema & RLS policies for `invoice_qr_tokens` and `qr_access_logs`.
- `src/lib/domain/__tests__/qr.test.ts` — 5 unit tests covering token uniqueness, zero-PII guarantee, expiry/revocation, phone masking, UPI URI, and vCard payloads.
- `public/bis-hallmark-logo.png` — Exact official BIS Hallmark emblem installed locally.

### Modified Files
- `src/types/models.ts` — Added `InvoiceQrToken`, `QrAccessLog`, and QR/portal toggles on `ShopSettings`.
- `src/lib/db/defaults.ts` & `src/lib/db/storage.ts` — Default QR portal settings & seamless IndexedDB migration.
- `src/context/CrmContext.tsx` — Auto-issues opaque revocable QR token on invoice creation; added `getActiveQrTokenForInvoice`, `regenerateInvoiceQrToken`, `revokeInvoiceQrToken`, `logQrAccess`.
- `src/components/print/PrintModal.tsx` — Added **A4 / A5 Paper Size switcher**, **Original / Duplicate / Triplicate Copy selector**, **Digital Invoice QR (`Scan to Save Your Bill Digitally`)**, **UPI Payment QR (`Scan to Pay`)**, optional **Shop Contact vCard QR (`Save Our Contact`)**, **Test QR Portal**, **Regenerate**, and **Revoke** toolbar actions, plus CGST/SGST tax breakdown & legal disclosures on receipts and invoices.
- `src/pages/SettingsPage.tsx` — Added **Digital Customer Portal & QR Code Controls** (separate toggles + token expiry days).
- `src/App.tsx` — Added public hash router (`/#/portal/<token>`).
- `vite.config.ts` — Added live `/health` and `/api/health` JSON endpoints.
- `src/pages/ProductsPage.tsx`, `src/pages/RatesPage.tsx`, `src/pages/InventoryPage.tsx` — Fixed stuck `0` / `010` numeric input behavior.
