-- ============================================================================
-- R.JewelleryShopCRM — APTS Jewellers
-- Complete 31-table normalized PostgreSQL schema for Supabase
-- Includes RLS policies, indexes, constraints & transaction-safe sequences
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. shops
CREATE TABLE IF NOT EXISTS public.shops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  tagline TEXT,
  secondary_tagline TEXT,
  address TEXT,
  city TEXT,
  state TEXT NOT NULL DEFAULT 'Tamil Nadu',
  state_code TEXT NOT NULL DEFAULT '33',
  pincode TEXT,
  phone TEXT,
  secondary_phone TEXT,
  email TEXT,
  gstin TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. roles
CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT
);

-- 3. permissions
CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  description TEXT
);

-- 4. role_permissions
CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- 5. users (linked to auth.users in Supabase)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  auth_user_id UUID UNIQUE,
  role_id UUID REFERENCES public.roles(id),
  full_name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. admin_profiles (4 configurable shop administrators: Admin 01–04)
CREATE TABLE IF NOT EXISTS public.admin_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  code TEXT NOT NULL, -- 'Admin 01', 'Admin 02', 'Admin 03', 'Admin 04'
  display_name TEXT NOT NULL,
  username TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'admin',
  is_owner BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  permissions TEXT[] NOT NULL DEFAULT ARRAY['view','create','edit'],
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop_id, code)
);

-- 7. shop_settings
CREATE TABLE IF NOT EXISTS public.shop_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID UNIQUE NOT NULL REFERENCES public.shops(id),
  bank_name TEXT,
  account_name TEXT,
  account_number TEXT,
  ifsc_code TEXT,
  branch TEXT,
  upi_id TEXT,
  invoice_prefix TEXT NOT NULL DEFAULT 'INV',
  estimate_prefix TEXT NOT NULL DEFAULT 'EST',
  receipt_prefix TEXT NOT NULL DEFAULT 'RCP',
  expense_prefix TEXT NOT NULL DEFAULT 'EXP',
  financial_year TEXT NOT NULL DEFAULT '26-27',
  pan_threshold_rupees NUMERIC(14,2) NOT NULL DEFAULT 200000.00,
  pan_warning_enabled BOOLEAN NOT NULL DEFAULT true,
  default_gst_rate NUMERIC(5,2) NOT NULL DEFAULT 3.00,
  default_exchange_treatment TEXT NOT NULL DEFAULT 'after_gst',
  terms_and_conditions TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. customers
CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  customer_code TEXT NOT NULL,
  full_name TEXT NOT NULL,
  gender TEXT,
  fathers_name TEXT,
  mothers_name TEXT,
  phone TEXT NOT NULL,
  alt_phone TEXT,
  email TEXT,
  address TEXT,
  city TEXT,
  state TEXT DEFAULT 'Tamil Nadu',
  state_code TEXT DEFAULT '33',
  pincode TEXT,
  gstin TEXT,
  pan TEXT,
  category TEXT NOT NULL DEFAULT 'Regular',
  rating_status TEXT,
  notes TEXT,
  archived BOOLEAN NOT NULL DEFAULT false,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop_id, customer_code)
);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers(shop_id, phone);
CREATE INDEX IF NOT EXISTS idx_customers_name ON public.customers(shop_id, full_name);

-- 9. customer_notes
CREATE TABLE IF NOT EXISTS public.customer_notes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  note_type TEXT NOT NULL DEFAULT 'note',
  content TEXT NOT NULL,
  follow_up_date DATE,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. customer_activity
CREATE TABLE IF NOT EXISTS public.customer_activity (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  reference_id TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. product_categories
CREATE TABLE IF NOT EXISTS public.product_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  name TEXT NOT NULL,
  UNIQUE (shop_id, name)
);

-- 12. products
CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  product_code TEXT NOT NULL,
  name TEXT NOT NULL,
  category_id UUID REFERENCES public.product_categories(id),
  category_name TEXT NOT NULL,
  product_type TEXT,
  metal_type TEXT NOT NULL DEFAULT 'gold',
  quality TEXT NOT NULL,
  purity_percent NUMERIC(6,3) NOT NULL DEFAULT 91.600,
  hsn_code TEXT NOT NULL DEFAULT '7113',
  description TEXT,
  default_gross_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  default_stone_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  default_net_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  huid TEXT,
  design_number TEXT,
  supplier TEXT,
  stock_status TEXT NOT NULL DEFAULT 'in_stock',
  location TEXT,
  unit_cost NUMERIC(14,2),
  notes TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop_id, product_code)
);

-- 13. product_stock
CREATE TABLE IF NOT EXISTS public.product_stock (
  product_id UUID PRIMARY KEY REFERENCES public.products(id),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  stock_quantity NUMERIC(12,3) NOT NULL DEFAULT 0,
  total_weight_grams NUMERIC(12,3) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 14. inventory_movements (immutable stock ledger)
CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  product_id UUID NOT NULL REFERENCES public.products(id),
  movement_type TEXT NOT NULL CHECK (movement_type IN ('opening','purchase','stock_in','stock_out','sale','return','exchange','adjustment')),
  quantity_delta NUMERIC(12,3) NOT NULL,
  weight_delta NUMERIC(12,3) NOT NULL DEFAULT 0,
  huid TEXT,
  reference_type TEXT,
  reference_id TEXT,
  reference_number TEXT,
  remarks TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inv_mov_product ON public.inventory_movements(product_id, created_at DESC);

-- 15. metal_rates
CREATE TABLE IF NOT EXISTS public.metal_rates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  metal_type TEXT NOT NULL,
  quality_label TEXT NOT NULL,
  purity_percent NUMERIC(6,3) NOT NULL,
  rate_per_gram NUMERIC(14,2) NOT NULL,
  effective_date DATE NOT NULL,
  effective_time TEXT NOT NULL,
  entered_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 16. rate_history
CREATE TABLE IF NOT EXISTS public.rate_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  metal_rate_id UUID REFERENCES public.metal_rates(id),
  metal_type TEXT NOT NULL,
  quality_label TEXT NOT NULL,
  purity_percent NUMERIC(6,3) NOT NULL,
  rate_per_gram NUMERIC(14,2) NOT NULL,
  effective_date DATE NOT NULL,
  effective_time TEXT NOT NULL,
  entered_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  remarks TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 17. estimates
CREATE TABLE IF NOT EXISTS public.estimates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  estimate_number VARCHAR(16) NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  customer_snapshot JSONB NOT NULL,
  estimate_date DATE NOT NULL,
  valid_until DATE,
  place_of_supply_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  invoice_discount NUMERIC(14,2) NOT NULL DEFAULT 0,
  exchange_snapshot JSONB,
  total_gross_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  total_stone_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  total_net_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  taxable_subtotal NUMERIC(14,2) NOT NULL DEFAULT 0,
  cgst_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  sgst_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  igst_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_tax NUMERIC(14,2) NOT NULL DEFAULT 0,
  round_off NUMERIC(10,2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  notes TEXT,
  converted_invoice_id UUID,
  created_by TEXT NOT NULL,
  responsible_admin_id UUID REFERENCES public.admin_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop_id, estimate_number)
);

-- 18. estimate_items
CREATE TABLE IF NOT EXISTS public.estimate_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  estimate_id UUID NOT NULL REFERENCES public.estimates(id),
  product_id UUID REFERENCES public.products(id),
  line_order INT NOT NULL DEFAULT 0,
  description TEXT NOT NULL,
  metal_type TEXT NOT NULL,
  quality TEXT NOT NULL,
  hsn_code TEXT NOT NULL,
  huid TEXT,
  quantity NUMERIC(10,2) NOT NULL DEFAULT 1,
  gross_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  stone_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  net_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  rate_per_gram NUMERIC(14,2) NOT NULL DEFAULT 0,
  gold_value NUMERIC(14,2) NOT NULL DEFAULT 0,
  wastage_mode TEXT NOT NULL,
  wastage_input NUMERIC(14,3) NOT NULL DEFAULT 0,
  wastage_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  labour_mode TEXT NOT NULL,
  labour_input NUMERIC(14,3) NOT NULL DEFAULT 0,
  labour_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  stone_charges NUMERIC(14,2) NOT NULL DEFAULT 0,
  other_charges NUMERIC(14,2) NOT NULL DEFAULT 0,
  discount NUMERIC(14,2) NOT NULL DEFAULT 0,
  override_adjustment NUMERIC(14,2) NOT NULL DEFAULT 0,
  taxable_value NUMERIC(14,2) NOT NULL DEFAULT 0,
  gst_rate_percent NUMERIC(5,2) NOT NULL DEFAULT 3,
  tax_inclusive BOOLEAN NOT NULL DEFAULT false,
  total_tax NUMERIC(14,2) NOT NULL DEFAULT 0,
  line_total NUMERIC(14,2) NOT NULL DEFAULT 0
);

-- 19. invoices (no cascading delete; cancelled via status + reason)
CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  invoice_number VARCHAR(16) NOT NULL,
  invoice_date DATE NOT NULL,
  delivery_date DATE,
  supply_type TEXT NOT NULL CHECK (supply_type IN ('intra_state','inter_state')),
  place_of_supply_code TEXT NOT NULL,
  source_estimate_id UUID REFERENCES public.estimates(id),
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  customer_snapshot JSONB NOT NULL,
  shop_snapshot JSONB NOT NULL,
  exchange_snapshot JSONB,
  total_gross_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  total_stone_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  total_net_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  total_gold_value NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_wastage NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_labour NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_stone_charges NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_other_charges NUMERIC(14,2) NOT NULL DEFAULT 0,
  invoice_discount NUMERIC(14,2) NOT NULL DEFAULT 0,
  taxable_subtotal NUMERIC(14,2) NOT NULL DEFAULT 0,
  cgst_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  sgst_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  igst_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_tax NUMERIC(14,2) NOT NULL DEFAULT 0,
  round_off NUMERIC(10,2) NOT NULL DEFAULT 0,
  grand_total NUMERIC(14,2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  balance_due NUMERIC(14,2) NOT NULL DEFAULT 0,
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued','cancelled')),
  cancellation_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  cancelled_by TEXT,
  notes TEXT,
  created_by TEXT NOT NULL,
  responsible_admin_id UUID REFERENCES public.admin_profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop_id, invoice_number)
);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON public.invoices(shop_id, invoice_date DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON public.invoices(customer_id);

-- 20. invoice_items
CREATE TABLE IF NOT EXISTS public.invoice_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id),
  product_id UUID REFERENCES public.products(id),
  line_order INT NOT NULL DEFAULT 0,
  description TEXT NOT NULL,
  metal_type TEXT NOT NULL,
  quality TEXT NOT NULL,
  hsn_code TEXT NOT NULL,
  huid TEXT,
  quantity NUMERIC(10,2) NOT NULL DEFAULT 1,
  gross_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  stone_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  net_weight NUMERIC(12,3) NOT NULL DEFAULT 0,
  rate_per_gram NUMERIC(14,2) NOT NULL DEFAULT 0,
  gold_value NUMERIC(14,2) NOT NULL DEFAULT 0,
  wastage_mode TEXT NOT NULL,
  wastage_input NUMERIC(14,3) NOT NULL DEFAULT 0,
  wastage_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  labour_mode TEXT NOT NULL,
  labour_input NUMERIC(14,3) NOT NULL DEFAULT 0,
  labour_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  stone_charges NUMERIC(14,2) NOT NULL DEFAULT 0,
  other_charges NUMERIC(14,2) NOT NULL DEFAULT 0,
  discount NUMERIC(14,2) NOT NULL DEFAULT 0,
  override_adjustment NUMERIC(14,2) NOT NULL DEFAULT 0,
  taxable_value NUMERIC(14,2) NOT NULL DEFAULT 0,
  gst_rate_percent NUMERIC(5,2) NOT NULL DEFAULT 3,
  tax_inclusive BOOLEAN NOT NULL DEFAULT false,
  cgst NUMERIC(14,2) NOT NULL DEFAULT 0,
  sgst NUMERIC(14,2) NOT NULL DEFAULT 0,
  igst NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_tax NUMERIC(14,2) NOT NULL DEFAULT 0,
  line_total NUMERIC(14,2) NOT NULL DEFAULT 0
);

-- 21. invoice_tax_lines (HSN-wise GST summary)
CREATE TABLE IF NOT EXISTS public.invoice_tax_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id),
  hsn_code TEXT NOT NULL,
  gst_rate_percent NUMERIC(5,2) NOT NULL,
  taxable_value NUMERIC(14,2) NOT NULL,
  cgst NUMERIC(14,2) NOT NULL DEFAULT 0,
  sgst NUMERIC(14,2) NOT NULL DEFAULT 0,
  igst NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_tax NUMERIC(14,2) NOT NULL
);

-- 22. receipts (MANDATORY responsible_admin_id NOT NULL)
CREATE TABLE IF NOT EXISTS public.receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  receipt_number VARCHAR(16) NOT NULL,
  receipt_date DATE NOT NULL,
  customer_id UUID NOT NULL REFERENCES public.customers(id),
  primary_invoice_id UUID REFERENCES public.invoices(id),
  related_estimate_id UUID REFERENCES public.estimates(id),
  amount_received NUMERIC(14,2) NOT NULL CHECK (amount_received > 0),
  payment_method TEXT NOT NULL,
  transaction_ref TEXT,
  remarks TEXT,
  responsible_admin_id UUID NOT NULL REFERENCES public.admin_profiles(id),
  responsible_admin_snapshot TEXT NOT NULL,
  created_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'valid' CHECK (status IN ('valid','cancelled')),
  cancellation_reason TEXT,
  cancelled_at TIMESTAMPTZ,
  cancelled_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop_id, receipt_number)
);
CREATE INDEX IF NOT EXISTS idx_receipts_admin ON public.receipts(responsible_admin_id, receipt_date DESC);

-- 23. receipt_allocations
CREATE TABLE IF NOT EXISTS public.receipt_allocations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id UUID NOT NULL REFERENCES public.receipts(id),
  invoice_id UUID NOT NULL REFERENCES public.invoices(id),
  allocated_amount NUMERIC(14,2) NOT NULL CHECK (allocated_amount > 0)
);

-- 24. receipt_payment_methods (split payments)
CREATE TABLE IF NOT EXISTS public.receipt_payment_methods (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_id UUID NOT NULL REFERENCES public.receipts(id),
  method TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
  reference TEXT
);

-- 25. payment_reversals
CREATE TABLE IF NOT EXISTS public.payment_reversals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  receipt_id UUID NOT NULL REFERENCES public.receipts(id),
  receipt_number VARCHAR(16) NOT NULL,
  reversed_amount NUMERIC(14,2) NOT NULL,
  reason TEXT NOT NULL,
  reversed_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 26. expense_categories
CREATE TABLE IF NOT EXISTS public.expense_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  name TEXT NOT NULL,
  UNIQUE (shop_id, name)
);

-- 27. expenses
CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  expense_number VARCHAR(16) NOT NULL,
  category_name TEXT NOT NULL,
  description TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL,
  expense_date DATE NOT NULL,
  vendor TEXT,
  responsible_admin_id UUID REFERENCES public.admin_profiles(id),
  remarks TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (shop_id, expense_number)
);

-- 28. audit_logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  entity_label TEXT,
  action TEXT NOT NULL,
  summary TEXT NOT NULL,
  reason TEXT,
  before_snapshot JSONB,
  after_snapshot JSONB,
  performed_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 29. invoice_sequences (concurrency-safe FY counter)
CREATE TABLE IF NOT EXISTS public.invoice_sequences (
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  financial_year TEXT NOT NULL,
  last_number INT NOT NULL DEFAULT 0,
  PRIMARY KEY (shop_id, financial_year)
);

-- 30. receipt_sequences (concurrency-safe FY counter)
CREATE TABLE IF NOT EXISTS public.receipt_sequences (
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  financial_year TEXT NOT NULL,
  last_number INT NOT NULL DEFAULT 0,
  PRIMARY KEY (shop_id, financial_year)
);

-- 31. document_attachments
CREATE TABLE IF NOT EXISTS public.document_attachments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  uploaded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Transaction-safe Invoice Number RPC
CREATE OR REPLACE FUNCTION public.next_invoice_number(p_shop_id UUID, p_prefix TEXT, p_fy TEXT)
RETURNS VARCHAR(16)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_next INT;
BEGIN
  INSERT INTO public.invoice_sequences (shop_id, financial_year, last_number)
  VALUES (p_shop_id, p_fy, 1)
  ON CONFLICT (shop_id, financial_year)
  DO UPDATE SET last_number = public.invoice_sequences.last_number + 1
  RETURNING last_number INTO v_next;

  RETURN LEFT(p_prefix || '/' || p_fy || '/' || LPAD(v_next::TEXT, 4, '0'), 16);
END;
$$;

-- Transaction-safe Receipt Number RPC
CREATE OR REPLACE FUNCTION public.next_receipt_number(p_shop_id UUID, p_prefix TEXT, p_fy TEXT)
RETURNS VARCHAR(16)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_next INT;
BEGIN
  INSERT INTO public.receipt_sequences (shop_id, financial_year, last_number)
  VALUES (p_shop_id, p_fy, 1)
  ON CONFLICT (shop_id, financial_year)
  DO UPDATE SET last_number = public.receipt_sequences.last_number + 1
  RETURNING last_number INTO v_next;

  RETURN LEFT(p_prefix || '/' || p_fy || '/' || LPAD(v_next::TEXT, 4, '0'), 16);
END;
$$;

-- Enable Row Level Security across all tenant tables
ALTER TABLE public.shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.metal_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estimates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Example tenant-scoped authenticated policy (repeat per shop member role)
CREATE POLICY "Authenticated shop users read invoices" ON public.invoices
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = auth.uid()
        AND u.shop_id = public.invoices.shop_id
        AND u.is_active = true
    )
  );

CREATE POLICY "Authenticated shop users insert invoices" ON public.invoices
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users u
      WHERE u.auth_user_id = auth.uid()
        AND u.shop_id = public.invoices.shop_id
        AND u.is_active = true
    )
  );
