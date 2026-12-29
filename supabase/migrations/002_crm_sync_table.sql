-- ============================================================================
-- R.JewelleryShopCRM — APTS Jewellers
-- Migration 002: Cloud Sync State Table for instant multi-device persistence
-- Run this AFTER 001_initial_schema.sql in Supabase SQL Editor.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.crm_workspace_state (
  workspace_key TEXT PRIMARY KEY,
  shop_name TEXT NOT NULL DEFAULT 'APTS JEWELLERS',
  schema_version TEXT NOT NULL DEFAULT '1.0.0',
  state_json JSONB NOT NULL,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.crm_workspace_state ENABLE ROW LEVEL SECURITY;

-- Note: For production multi-user security, replace these policies with
-- authenticated user policies (e.g. auth.role() = 'authenticated').
-- Currently scoped to the single shop workspace key for immediate setup.
DROP POLICY IF EXISTS "Allow read apts workspace state" ON public.crm_workspace_state;
CREATE POLICY "Allow read apts workspace state"
  ON public.crm_workspace_state
  FOR SELECT
  USING (workspace_key = 'apts-jewellers-primary');

DROP POLICY IF EXISTS "Allow insert apts workspace state" ON public.crm_workspace_state;
CREATE POLICY "Allow insert apts workspace state"
  ON public.crm_workspace_state
  FOR INSERT
  WITH CHECK (workspace_key = 'apts-jewellers-primary');

DROP POLICY IF EXISTS "Allow update apts workspace state" ON public.crm_workspace_state;
CREATE POLICY "Allow update apts workspace state"
  ON public.crm_workspace_state
  FOR UPDATE
  USING (workspace_key = 'apts-jewellers-primary')
  WITH CHECK (workspace_key = 'apts-jewellers-primary');
