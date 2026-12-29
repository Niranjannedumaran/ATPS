import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// Public browser-safe Supabase project URL & publishable key (RLS enforced).
// Environment variables always take precedence when configured in Vercel / .env.
const DEFAULT_SUPABASE_URL = 'https://uuglbqpqotmbpvoewvaf.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_hCK8PHyGy3GSeaB_JKL5Ng_V0RedSJ7';

const supabaseUrl = (
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) || DEFAULT_SUPABASE_URL
).trim();
const supabaseKey = (
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
  DEFAULT_SUPABASE_PUBLISHABLE_KEY
).trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    })
  : null;

export function getSupabaseConfigInfo(): { configured: boolean; url: string } {
  return {
    configured: isSupabaseConfigured,
    url: supabaseUrl,
  };
}
