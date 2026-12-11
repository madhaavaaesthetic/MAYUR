import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { supabaseEnv } from "./env";
import { timedFetch } from "./timed-fetch";

/**
 * Refreshes the Supabase session cookie on every request and returns the verified claims.
 * getClaims() checks the JWT signature against the project's JWKS, so it is safe to trust for routing.
 */
export async function updateSession(request: NextRequest) {
  const { url, publishableKey } = supabaseEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient(url, publishableKey, {
    global: { fetch: timedFetch },
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // Must run immediately after creating the client: this is what refreshes an expired session.
  const { data } = await supabase.auth.getClaims();

  return { response, claims: data?.claims ?? null };
}
