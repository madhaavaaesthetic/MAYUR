import "server-only";
import { revalidatePath } from "next/cache";
import { availability } from "@/lib/scheduling";
import { createAdminClient } from "@/lib/supabase/admin";
import { zonedToUtcIso } from "@/lib/time";

/** Callers must have verified the visit belongs to the patient (portal session or a valid /r/ token). */
export async function moveAppointment(a: { id: string; branch_id: string; staff_id: string | null; starts_at: string; ends_at: string }, date: string, start: number): Promise<{ error?: string; ok?: string }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(start)) return { error: "Choose a time." };
  const db = createAdminClient();
  // Same window the slot picker offers (today … booking days-ahead, max 14), so a hand-made request can't go further.
  const { getBookingSettings } = await import("@/lib/scheduling");
  const { addDays, zonedToday } = await import("@/lib/time");
  const [settings, { data: br }] = await Promise.all([getBookingSettings(db), db.from("branches").select("timezone").eq("id", a.branch_id).single()]);
  const today = zonedToday(br?.timezone ?? "Asia/Kolkata");
  if (date < today || date > addDays(today, Math.max(1, Math.min(14, settings.daysAhead || 14)) - 1)) return { error: "Pick a day from the list." };
  const duration = Math.round((new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60_000);
  const { timezone, days } = await availability({ branchId: a.branch_id, from: date, days: 1, durationMinutes: duration, staffId: a.staff_id, excludeAppointmentId: a.id }, db);
  if (days[0]?.slots.find((s) => s.start === start)?.status !== "open") return { error: "That time was just taken. Please pick another." };
  const startsAt = zonedToUtcIso(date, start, timezone);
  const { error } = await db
    .from("appointments")
    .update({ starts_at: startsAt, ends_at: new Date(new Date(startsAt).getTime() + duration * 60_000).toISOString(), status: "scheduled" })
    .eq("id", a.id);
  if (error) return { error: "Couldn't move the visit. Please call the clinic." };
  revalidatePath("/p", "layout");
  return { ok: "Your visit has been moved." };
}


/** A self-reschedule link token → its upcoming appointment, or null if unknown, expired or no longer movable. */
export async function resolveLinkToken(token: string) {
  if (!/^[0-9a-f]{48}$/.test(token)) return null;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  const db = createAdminClient();
  const { data: link } = await db.from("appointment_links").select("id, appointment_id, expires_at").eq("token_hash", hash).maybeSingle();
  if (!link || new Date(link.expires_at).getTime() < Date.now()) return null;
  const { data: a } = await db
    .from("appointments")
    .select("id, ref, branch_id, business_id, staff_id, starts_at, ends_at, status, patients(full_name), branches(name, timezone, phone), appointment_services(services(name))")
    .eq("id", link.appointment_id)
    .maybeSingle();
  if (!a) return null;
  await db.from("appointment_links").update({ last_used_at: new Date().toISOString() }).eq("id", link.id);
  return a;
}

/** Two weeks of bookable slots for the portal slot picker (respects booking.days_ahead and minimum notice). */
export async function portalDays(input: { branchId: string; durationMinutes: number; staffId: string | null; excludeAppointmentId?: string; consult?: boolean }) {
  const db = createAdminClient();
  const { getBookingSettings } = await import("@/lib/scheduling");
  const { zonedToday } = await import("@/lib/time");
  const settings = await getBookingSettings(db);
  const { data: branch } = await db.from("branches").select("timezone").eq("id", input.branchId).single();
  const from = zonedToday(branch?.timezone ?? "Asia/Kolkata");
  const { days } = await availability(
    {
      branchId: input.branchId,
      from,
      days: Math.max(1, Math.min(14, settings.daysAhead || 14)),
      durationMinutes: input.durationMinutes,
      staffId: input.staffId,
      excludeAppointmentId: input.excludeAppointmentId,
      ...(input.consult ? { branchCapacity: settings.slotCapacity, countTypes: ["consultation", "follow_up"] } : {}),
    },
    db,
  );
  return days.map((d) => ({ date: d.date, state: d.state, label: d.label, slots: d.slots.map((s) => ({ start: s.start, status: s.status })) }));
}
