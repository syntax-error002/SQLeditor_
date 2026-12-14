import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Cloud sync is optional. SQLeditor_ works fully offline; set
 * VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see .env.example and
 * SUPABASE_SETUP.md) to let people sign in and sync saved queries.
 */
const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

function looksConfigured(u: string, k: string): boolean {
  if (!u || !k || k === 'ADD' || u === 'ADD') return false;
  try {
    return new URL(u).protocol === 'https:';
  } catch {
    return false;
  }
}

export const isCloudConfigured = looksConfigured(url, anonKey);

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  if (!isCloudConfigured) return null;
  if (!client) {
    client = createClient(url, anonKey, {
      auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true },
    });
  }
  return client;
}

export function requireSupabase(): SupabaseClient {
  const sb = getSupabase();
  if (!sb) throw new Error('Cloud sync is not configured for this deployment.');
  return sb;
}
