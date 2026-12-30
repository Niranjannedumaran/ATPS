import type { DatabaseState, QrAccessLog } from '@/types/models';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { createId, nowISO } from '@/lib/utils';
import { isSupabaseConfigured, supabase } from './supabaseClient';

const WORKSPACE_KEY = 'apts-jewellers-primary';
const TABLE_NAME = 'crm_workspace_state';

export interface SupabaseSyncResult {
  ok: boolean;
  message: string;
  needsMigration?: boolean;
  updatedAt?: string;
}

export interface WorkspaceRealtimeEvent {
  updatedAt?: string;
  updatedBy?: string;
}

export type RealtimeStatus = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED';

/** Returns true when `candidate` is strictly newer than `current` (ISO timestamps). */
export function isNewerTimestamp(candidate?: string | null, current?: string | null): boolean {
  if (!candidate) return false;
  if (!current) return true;
  const a = new Date(candidate).getTime();
  const b = new Date(current).getTime();
  if (Number.isNaN(a) || Number.isNaN(b)) return candidate > current;
  return a > b;
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const msg = (error.message ?? '').toLowerCase();
  return (
    error.code === '42P01' ||
    error.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('schema cache')
  );
}

export async function testSupabaseConnection(): Promise<SupabaseSyncResult> {
  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      message: 'Supabase URL or publishable key is missing in .env.',
    };
  }
  try {
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .select('workspace_key, updated_at')
      .eq('workspace_key', WORKSPACE_KEY)
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error)) {
        return {
          ok: false,
          needsMigration: true,
          message:
            'Connected to Supabase API, but table "crm_workspace_state" is not created yet. Run supabase/migrations/002_crm_sync_table.sql in Supabase SQL Editor.',
        };
      }
      return {
        ok: false,
        message: `Supabase error: ${error.message}`,
      };
    }

    return {
      ok: true,
      updatedAt: data?.updated_at,
      message: data
        ? `Connected to Supabase! Cloud snapshot found (last updated ${new Date(data.updated_at).toLocaleString('en-IN')}).`
        : 'Connected to Supabase! Ready to push your initial workspace state.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Network error connecting to Supabase.',
    };
  }
}

/**
 * Lightweight metadata poll used as a fallback for environments where the
 * Supabase Realtime socket is unavailable. Reads only `updated_at` so the
 * full workspace snapshot is fetched only when it actually changed.
 */
export async function fetchWorkspaceUpdatedAt(): Promise<{
  ok: boolean;
  empty?: boolean;
  needsMigration?: boolean;
  updatedAt?: string;
  updatedBy?: string;
  message: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, message: 'Supabase is not configured.' };
  }
  try {
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .select('updated_at, updated_by')
      .eq('workspace_key', WORKSPACE_KEY)
      .maybeSingle();

    if (error) {
      return {
        ok: false,
        needsMigration: isMissingTableError(error),
        message: error.message,
      };
    }
    if (!data?.updated_at) {
      return { ok: false, empty: true, message: 'No cloud data found yet in Supabase.' };
    }
    return {
      ok: true,
      updatedAt: data.updated_at as string,
      updatedBy: (data.updated_by as string | null) ?? undefined,
      message: 'Cloud workspace metadata loaded.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to check cloud metadata.',
    };
  }
}

export async function pullStateFromSupabase(): Promise<{
  ok: boolean;
  empty?: boolean;
  needsMigration?: boolean;
  state?: DatabaseState;
  updatedAt?: string;
  updatedBy?: string;
  message: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, message: 'Supabase is not configured.' };
  }
  try {
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .select('state_json, updated_at, updated_by')
      .eq('workspace_key', WORKSPACE_KEY)
      .maybeSingle();

    if (error) {
      return {
        ok: false,
        needsMigration: isMissingTableError(error),
        message: isMissingTableError(error)
          ? 'Run supabase/migrations/002_crm_sync_table.sql in Supabase SQL Editor first.'
          : error.message,
      };
    }
    if (!data?.state_json) {
      return { ok: false, empty: true, message: 'No cloud data found yet in Supabase.' };
    }
    return {
      ok: true,
      state: data.state_json as DatabaseState,
      updatedAt: data.updated_at,
      updatedBy: data.updated_by ?? undefined,
      message: 'Loaded live data from Supabase cloud.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to pull from Supabase.',
    };
  }
}

export async function pushStateToSupabase(
  state: DatabaseState,
  updatedBy: string
): Promise<SupabaseSyncResult> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, message: 'Supabase is not configured.' };
  }
  try {
    const now = new Date().toISOString();
    const { error } = await supabase.from(TABLE_NAME).upsert(
      {
        workspace_key: WORKSPACE_KEY,
        shop_name: state.settings.shopName,
        schema_version: '1.0.0',
        state_json: state,
        updated_by: updatedBy,
        updated_at: now,
      },
      { onConflict: 'workspace_key' }
    );
    if (error) {
      if (isMissingTableError(error)) {
        return {
          ok: false,
          needsMigration: true,
          message:
            'Run supabase/migrations/002_crm_sync_table.sql in Supabase SQL Editor first.',
        };
      }
      return { ok: false, message: error.message };
    }
    return {
      ok: true,
      updatedAt: now,
      message: 'Synced workspace data to Supabase cloud.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to push to Supabase.',
    };
  }
}

/**
 * Append a customer portal access log entry atomically to the cloud workspace
 * snapshot (via the `append_crm_qr_access_log` RPC from migration 004).
 * This avoids a public portal browser ever writing a full stale CRM snapshot.
 */
export async function appendQrAccessLogToCloud(
  entry: Omit<QrAccessLog, 'id' | 'createdAt'>
): Promise<{ ok: boolean; message: string }> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, message: 'Supabase is not configured.' };
  }
  try {
    const fullEntry: QrAccessLog = {
      ...entry,
      id: createId(),
      createdAt: nowISO(),
    };
    const { error } = await supabase.rpc('append_crm_qr_access_log', {
      p_workspace_key: WORKSPACE_KEY,
      p_entry: fullEntry,
    });
    if (error) {
      return { ok: false, message: error.message };
    }
    return { ok: true, message: 'Access log saved to cloud.' };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Failed to save access log.',
    };
  }
}

/**
 * Subscribe to live PostgreSQL changes on the shared shop workspace row.
 * Requires migration `004_realtime_workspace.sql` to publish the table to
 * Supabase Realtime; if unavailable, the caller falls back to metadata polling.
 */
export function subscribeToWorkspaceState(
  onEvent: (event: WorkspaceRealtimeEvent) => void,
  onStatus?: (status: RealtimeStatus) => void
): () => void {
  if (!isSupabaseConfigured || !supabase) return () => {};

  const channel: RealtimeChannel = supabase
    .channel(`crm-workspace-live-${WORKSPACE_KEY}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: TABLE_NAME,
        filter: `workspace_key=eq.${WORKSPACE_KEY}`,
      },
      (payload) => {
        const row = (payload.new ?? {}) as { updated_at?: string; updated_by?: string };
        onEvent({ updatedAt: row.updated_at, updatedBy: row.updated_by });
      }
    )
    .subscribe((status) => {
      if (
        status === 'SUBSCRIBED' ||
        status === 'CHANNEL_ERROR' ||
        status === 'TIMED_OUT' ||
        status === 'CLOSED'
      ) {
        onStatus?.(status);
      }
    });

  return () => {
    if (supabase) {
      void supabase.removeChannel(channel);
    }
  };
}
