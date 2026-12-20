import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const isConfigured = Boolean(url && key && !url.includes('YOUR_PROJECT') && !key.includes('YOUR_SUPABASE'));
export const supabase = isConfigured ? createClient(url, key) : null;

export function requireSupabase() {
  if (!supabase) throw new Error('Supabase is not configured. Add your project URL and anon/publishable key to the .env file, then restart the app.');
  return supabase;
}