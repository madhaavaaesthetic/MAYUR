import "server-only";
import { cookies } from "next/headers";
import { maskPhone } from "@/lib/auth/portal";
import { createAdminClient } from "@/lib/supabase/admin";

export const JOIN_COOKIE = "mayur_join";
export const CODE_TTL_MS = 10 * 60_000;
export const TICKET_TTL_MS = 30 * 60_000;
export const MAX_ATTEMPTS = 5;

/**
 * Where a sign-up stands after a reload (e.g. the page refreshed itself during an app update): a code waiting
 * to be entered, or a verified number waiting for the details. Server-only (not a server action), so the full
 * number never goes to the browser.
 */
export async function pendingJoin(): Promise<{ step: "code" | "details"; masked: string; phone: string } | null> {
  const id = (await cookies()).get(JOIN_COOKIE)?.value;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data: req } = await createAdminClient().from("portal_otp_requests").select("phone, status, attempts, patient_id, created_at, verified_at").eq("id", id).maybeSingle();
  if (!req) return null;
  if (req.status === "sent" && req.attempts < MAX_ATTEMPTS && Date.now() - new Date(req.created_at).getTime() <= CODE_TTL_MS) {
    return { step: "code", masked: maskPhone(req.phone), phone: req.phone };
  }
  if (req.status === "verified" && !req.patient_id && req.verified_at && Date.now() - new Date(req.verified_at).getTime() <= TICKET_TTL_MS) {
    return { step: "details", masked: maskPhone(req.phone), phone: req.phone };
  }
  return null;
}
