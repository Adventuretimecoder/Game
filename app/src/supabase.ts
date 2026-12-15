import { createClient } from '@supabase/supabase-js';
import { logEntry } from './errlog';
// The URL and publishable key are public by design. All protection is done by
// Row Level Security and server-side functions in the database.
export const SUPABASE_URL = 'https://qkvpjjghihvnbebzrljy.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_fhegA_OZIP6_B3PY9aZxVA_tZqQqCFU';
export const sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
  realtime: { params: { eventsPerSecond: 20 } },
});
export async function rpc<T = any>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await sb.rpc(fn, args);
  if (error) { logEntry('rpc:' + fn, error.message); throw new Error(error.message); }
  return data as T;
}
