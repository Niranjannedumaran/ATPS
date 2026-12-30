-- ============================================================================
-- R.JewelleryShopCRM — APTS Jewellers
-- Migration 004: Live Realtime Sync for the Shop Workspace + Portal Log RPC
-- Run this AFTER 002_crm_sync_table.sql in the Supabase SQL Editor.
-- ============================================================================

-- 1. Publish the workspace snapshot table to Supabase Realtime so every open
--    device (counter, billing desk, owner phone) receives live updates instantly.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'crm_workspace_state'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.crm_workspace_state;
  END IF;
END
$$;

-- Include full row data in change payloads (needed for filtered subscriptions).
ALTER TABLE public.crm_workspace_state REPLICA IDENTITY FULL;

-- 2. Atomic append of a customer QR portal access log entry into state_json.
--    Portal browsers (public anon key) call this RPC instead of overwriting the
--    whole workspace snapshot, so a scan can never clobber live shop data.
CREATE OR REPLACE FUNCTION public.append_crm_qr_access_log(
  p_workspace_key TEXT,
  p_entry JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.crm_workspace_state s
  SET state_json = jsonb_set(
        s.state_json,
        '{qrAccessLogs}',
        jsonb_build_array(p_entry) || COALESCE(
          (
            SELECT jsonb_agg(elem ORDER BY ord)
            FROM jsonb_array_elements(COALESCE(s.state_json->'qrAccessLogs', '[]'::jsonb))
              WITH ORDINALITY AS t(elem, ord)
            WHERE ord < 500
          ),
          '[]'::jsonb
        ),
        true
      ),
      updated_by = COALESCE(p_entry->>'invoiceNumber', 'Customer QR Portal'),
      updated_at = now()
  WHERE s.workspace_key = p_workspace_key;
END;
$$;

REVOKE ALL ON FUNCTION public.append_crm_qr_access_log(TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.append_crm_qr_access_log(TEXT, JSONB) TO anon, authenticated;
