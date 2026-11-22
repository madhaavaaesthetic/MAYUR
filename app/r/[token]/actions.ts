"use server";

import { hoursUntil, portalSettings } from "@/lib/portal";
import { moveAppointment, resolveLinkToken } from "@/lib/portal-booking";
import { createAdminClient } from "@/lib/supabase/admin";

type Result = { error?: string; ok?: string };

async function movable(token: string, key: "rescheduleMinHours" | "cancelMinHours") {
  const a = await resolveLinkToken(token);
  if (!a || !["scheduled", "confirmed"].includes(a.status)) return { error: "This link has expired. Please call the clinic." };
  const s = await portalSettings(a.business_id);
  if (hoursUntil(a.starts_at) < s[key]) return { error: `Changes are possible up to ${s[key]} hours before the visit. Please call the clinic.` };
  return { a };
}

/** Patient moves their visit from a self-reschedule link (no sign-in). */
export async function publicReschedule(token: string, date: string, start: number): Promise<Result> {
  const r = await movable(token, "rescheduleMinHours");
  if ("error" in r) return { error: r.error };
  return moveAppointment(r.a, date, start);
}

export async function publicCancel(token: string): Promise<Result> {
  const r = await movable(token, "cancelMinHours");
  if ("error" in r) return { error: r.error };
  const { error } = await createAdminClient().from("appointments").update({ status: "cancelled", cancellation_reason: "Cancelled by the patient (self-service link)" }).eq("id", r.a.id);
  return error ? { error: "Couldn't cancel. Please call the clinic." } : { ok: "Your visit is cancelled." };
}
