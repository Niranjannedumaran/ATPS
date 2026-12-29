import type { DatabaseState } from '@/types/models';
import { isSupabaseConfigured, supabase } from './supabaseClient';

const WORKSPACE_KEY = 'apts-jewellers-primary';
const TABLE_NAME = 'crm_workspace_state';

export interface SupabaseSyncResult {
  ok: boolean;
  message: string;
  needsMigration?: boolean;
  updatedAt?: string;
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
      if (
        error.code === '42P01' ||
        error.message.toLowerCase().includes('does not exist') ||
        error.message.toLowerCase().includes('schema cache')
      ) {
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

export async function pullStateFromSupabase(): Promise<{
  ok: boolean;
  empty?: boolean;
  needsMigration?: boolean;
  state?: DatabaseState;
  updatedAt?: string;
  message: string;
}> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, message: 'Supabase is not configured.' };
  }
  try {
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .select('state_json, updated_at')
      .eq('workspace_key', WORKSPACE_KEY)
      .maybeSingle();

    if (error) {
      const missingTable =
        error.code === '42P01' ||
        error.message.toLowerCase().includes('does not exist') ||
        error.message.toLowerCase().includes('schema cache');
      return {
        ok: false,
        needsMigration: missingTable,
        message: missingTable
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
      if (
        error.code === '42P01' ||
        error.message.toLowerCase().includes('does not exist') ||
        error.message.toLowerCase().includes('schema cache')
      ) {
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
