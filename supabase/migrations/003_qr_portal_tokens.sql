-- ============================================================================
-- R.JewelleryShopCRM — APTS Jewellers
-- Migration 003: Secure Digital Customer QR Tokens & Access Logs
-- Never embeds PII in QR URLs; opaque revocable tokens with expiry & audit log.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.invoice_qr_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  token TEXT UNIQUE NOT NULL, -- cryptographically random base64url token
  invoice_id UUID NOT NULL REFERENCES public.invoices(id),
  invoice_number VARCHAR(16) NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  revoked_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_qr_tokens_token ON public.invoice_qr_tokens(token);
CREATE INDEX IF NOT EXISTS idx_qr_tokens_invoice ON public.invoice_qr_tokens(invoice_id);

CREATE TABLE IF NOT EXISTS public.qr_access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_id UUID REFERENCES public.invoice_qr_tokens(id),
  invoice_number VARCHAR(16),
  event_type TEXT NOT NULL CHECK (event_type IN ('scan_opened', 'otp_requested', 'otp_verified', 'otp_failed', 'pdf_downloaded', 'token_revoked', 'token_expired')),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.invoice_qr_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qr_access_logs ENABLE ROW LEVEL SECURITY;

-- Admin policies (restrict to authenticated shop staff in production)
DROP POLICY IF EXISTS "Shop staff manage qr tokens" ON public.invoice_qr_tokens;
CREATE POLICY "Shop staff manage qr tokens"
  ON public.invoice_qr_tokens
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = auth.uid()
        AND u.shop_id = public.invoice_qr_tokens.shop_id
        AND u.is_active = true
    )
  );
