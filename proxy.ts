import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

/** Paths reachable without a session. Webhooks, cron and the public API authenticate with their own signatures/secrets. */
const PUBLIC_PREFIXES = [
  "/login",
  "/p/login",
  "/p/join",
  "/api/webhooks/",
  "/api/cron",
  "/api/public/",
  "/r/",
  // Skeleton capture pages (fake layouts only) for `pnpm bones`; they 404 in production anyway.
  ...(process.env.NODE_ENV === "production" ? [] : ["/dev/bones"]),
];
/** Portal install files (web app manifest, service worker, icons): served to anyone, signed in or not. */
const PWA_FILES = ["/p/manifest.webmanifest", "/p/sw.js", "/p/offline", "/p/icon-192.png", "/p/icon-512.png"];

const isPortalPath = (p: string) => p === "/p" || p.startsWith("/p/");

/** Security headers on every page and redirect (M8 security pass). CSP is limited to directives that can't break Next's inline scripts. */
const SECURITY_HEADERS: Record<string, string> = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(self), microphone=(), geolocation=(), payment=()",
  "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self' https://*.razorpay.com",
};
function secure(res: NextResponse) {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v);
  return res;
}

/** The app's one address. Old workers.dev browser visits are sent here; API/webhook calls keep working until callers move. */
const CANONICAL_HOST = "mayur360.com";

export async function proxy(request: NextRequest) {
  const host = request.headers.get("host") ?? "";
  if (host.endsWith(".workers.dev") && (request.method === "GET" || request.method === "HEAD") && !request.nextUrl.pathname.startsWith("/api/")) {
    const url = new URL(request.nextUrl.pathname + request.nextUrl.search, `https://${CANONICAL_HOST}`);
    return secure(NextResponse.redirect(url, 301));
  }
  return secure(await route(request));
}

async function route(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;
  if (PWA_FILES.includes(pathname)) return NextResponse.next();
  const { response, claims } = await updateSession(request);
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
    if (pathname.startsWith("/r/")) return response; // self-reschedule links work signed in too
    if (pathname === "/p/login" || pathname === "/p/join" || (!isPortalPath(pathname) && !pathname.startsWith("/api/"))) return go("/p");
    return response;
  }
  // Staff on a temporary password (new login or admin reset) must choose their own before anything else.
  const mustChange = (claims?.app_metadata as { must_change_password?: boolean } | undefined)?.must_change_password === true;
  if (mustChange) {
    if (pathname === "/set-password" || pathname.startsWith("/api/")) return response;
    return go("/set-password");
  }
  if (pathname === "/set-password") return go("/dashboard");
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
