import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// null when the env vars are missing, so the app still runs in demo mode.
export const supabase = url && key ? createClient(url, key) : null;