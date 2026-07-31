import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const disabledForLocalQa = process.env.NEXT_PUBLIC_DISABLE_SUPABASE === "1";

export const supabase = !disabledForLocalQa && url && key ? createClient(url, key) : null;
export const isSupabaseConfigured = Boolean(supabase);
