import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/db/types";

/** Browser Supabase client. Only for Realtime subscriptions and client-only reads; mutations go through server actions. */
export function createClient() {
  return createBrowserClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
  );
}
