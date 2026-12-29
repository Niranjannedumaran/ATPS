# KNOWN_ISSUES.md — R.JewelleryShopCRM (APTS JEWELLERS)

1. **SMS OTP Delivery in Production**: The Digital Customer Portal (`/#/portal/<token>`) currently displays a clearly labelled **Demo Preview OTP** inside the browser so the full scan → verify → unlock → download flow can be tested offline. Before live public launch, connect it to a real server-side SMS OTP provider (e.g., Supabase Auth Phone OTP / MSG91 / Twilio) so the OTP is never shown on screen.
2. **Migration `003_qr_portal_tokens.sql`**: Run `supabase/migrations/003_qr_portal_tokens.sql` in your Supabase SQL Editor to add `invoice_qr_tokens` and `qr_access_logs` tables to your cloud database (tables `001` and `002` are already live).
3. **E-Invoice IRN QR**: Per GST rules, e-invoicing applies only above the government turnover threshold; the app never generates fake IRN QR codes.
4. **Public Domain for Physical QR Scans**: Printed QR codes currently use `window.location.origin` (`http://localhost:5173`). When deployed to a real HTTPS domain (e.g., `https://aptsjewellers.in`), printed QR codes will open directly from any customer's mobile camera.
5. **Security Reminder**: Rotate the database password and `sb_secret_...` key previously shared in chat via Supabase Dashboard settings.
