import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

/** Paths reachable without a session. Webhooks, cron and the public API authenticate with their own signatures/secrets. */
const PUBLIC_PREFIXES = ["/login", "/p/login", "/api/webhooks/", "/api/cron", "/api/public/"];

const isPortalPath = (p: string) => p === "/p" || p.startsWith("/p/");

export async function proxy(request: NextRequest) {
  const { response, claims } = await updateSession(request);
  const { pathname, search } = request.nextUrl;
  const go = (path: string, query = "") => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = query;
    return copyCookies(response, NextResponse.redirect(url));
  };

  const isPublic = PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p));
  const isPatient = (claims?.app_metadata as { kind?: string } | undefined)?.kind === "patient";

  if (!claims) {
    if (isPublic) return response;
    if (isPortalPath(pathname)) return go("/p/login");
    return go("/login", pathname === "/" ? "" : `?next=${encodeURIComponent(pathname + search)}`);
  }

  // Patients live in /p; staff never need it. Each side is bounced to its own home.
  if (isPatient) {
    if (pathname === "/p/login" || (!isPortalPath(pathname) && !pathname.startsWith("/api/"))) return go("/p");
    return response;
  }
  if (isPortalPath(pathname) || pathname === "/") return go("/dashboard");
  return response;
}

/** Keep any refreshed session cookies when we answer with a redirect instead of the original response. */
function copyCookies(from: NextResponse, to: NextResponse) {
  from.cookies.getAll().forEach((cookie) => to.cookies.set(cookie));
  return to;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|logo.png|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
