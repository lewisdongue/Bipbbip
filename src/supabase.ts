import { createClient } from '@supabase/supabase-js';
export const SUPABASE_URL = 'https://boxblftwprdyddugtsem.supabase.co';
export const supabase = createClient(SUPABASE_URL, 'sb_publishable_-AsZi--wJYT83OwWEnakHA_n0HAS_lJ', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
});
export const PACKS: [number, number][] = [[100, 100], [500, 550], [1000, 1200], [2000, 2600], [5000, 7000], [10000, 15000], [20000, 50000]];
