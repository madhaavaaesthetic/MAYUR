import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/types";
import { supabaseEnv } from "./env";
import { timedFetch } from "./timed-fetch";

/**
 * Secret-key client that BYPASSES Row Level Security.
 * Only for webhooks, cron jobs and the patient OTP login flow — never in code acting on behalf of a signed-in user.
 */
export function createAdminClient() {
  const { url } = supabaseEnv();
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!secretKey) throw new Error("Missing SUPABASE_SECRET_KEY (server-only secret).");

  return createSupabaseClient<Database>(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: timedFetch },
  });
}
