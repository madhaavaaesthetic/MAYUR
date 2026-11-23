import "server-only";
import { headers } from "next/headers";

/** The one public address of the app. Links in messages, QR codes and payment callbacks always use it. */
export const CANONICAL_ORIGIN = "https://mayur360.com";

/**
 * Origin for links the app hands out. Production: APP_URL (https://mayur360.com), so a link made while
 * someone is on the old workers.dev address still points at the real domain. Local dev: the request's host.
 */
export async function appUrl() {
  const configured = process.env.APP_URL?.replace(/\/+$/, "");
  if (configured && /^https?:\/\//.test(configured)) return configured;
  const h = await headers();
  const host = h.get("host") ?? "localhost:3000";
  const proto = host.startsWith("localhost") || host.startsWith("127.") ? "http" : (h.get("x-forwarded-proto") ?? "https");
  return `${proto}://${host}`;
}
