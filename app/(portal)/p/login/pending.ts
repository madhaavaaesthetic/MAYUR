import "server-only";
import { cookies } from "next/headers";
import { maskPhone, OTP_COOKIE } from "@/lib/auth/portal";
import { createAdminClient } from "@/lib/supabase/admin";

export const CODE_TTL_MS = 10 * 60_000;
export const MAX_ATTEMPTS = 5;

/**
 * A code that is still waiting to be entered (the request id is in the httpOnly cookie). Lets the login page
 * reopen at the code step after a reload — e.g. when the page refreshed itself during an app update right
 * after "Send code" — instead of sending the person back to the number step while the SMS is on its way.
 * Server-only (not a server action): the full number never goes to the browser.
 */
export async function pendingCode(): Promise<{ masked: string; phone: string } | null> {
  const id = (await cookies()).get(OTP_COOKIE)?.value;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data: req } = await createAdminClient().from("portal_otp_requests").select("phone, status, attempts, created_at").eq("id", id).maybeSingle();
  if (!req || (req.status !== "sent" && req.status !== "unregistered") || req.attempts >= MAX_ATTEMPTS) return null;
  if (Date.now() - new Date(req.created_at).getTime() > CODE_TTL_MS) return null;
  return { masked: maskPhone(req.phone), phone: req.phone };
}
