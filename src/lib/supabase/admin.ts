import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabasePublicEnv } from "./env";

/**
 * Service-role client: bypasses RLS. SERVER ONLY — used for Storage and for inviting nurses.
 * Never import from client components.
 */
let admin: SupabaseClient | null = null;
export function supabaseAdmin(): SupabaseClient {
  if (admin) return admin;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set.");
  admin = createClient(supabasePublicEnv().url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return admin;
}
