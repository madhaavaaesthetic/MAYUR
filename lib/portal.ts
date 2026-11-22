import "server-only";
import { redirect } from "next/navigation";
import { isPatientClaims } from "@/lib/auth/portal";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type PortalProfile = { id: string; name: string; code: string; relation: string };
export type PortalContext = {
  supabase: Awaited<ReturnType<typeof createClient>>;
  selfId: string;
  /** The patient the portal is showing (self, or a ward the guardian switched to). RLS follows this. */
  patientId: string;
  profiles: PortalProfile[];
  patient: { id: string; business_id: string; registered_branch_id: string; full_name: string; code: string; phone: string | null; email: string | null };
};

/**
 * Signed-in patient for a portal page / action. Catalogue reads (branches, services, products, slots) use the admin
 * client because patients have no RLS access to them; anything personal is read with the patient's own session.
 */
export async function requirePatient(): Promise<PortalContext> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims || !isPatientClaims(claims.claims)) redirect("/p/login");
  const { data } = await supabase.rpc("portal_profiles");
  const p = data as { self: string; active: string; profiles: PortalProfile[] } | null;
  if (!p?.active) redirect("/p/login");
  const { data: patient } = await createAdminClient()
    .from("patients")
    .select("id, business_id, registered_branch_id, full_name, code, phone, email")
    .eq("id", p.active)
    .single();
  if (!patient) redirect("/p/login");
  return { supabase, selfId: p.self, patientId: p.active, profiles: p.profiles ?? [], patient };
}

/** Same as requirePatient but returns null instead of redirecting (server actions). */
export async function currentPatient(): Promise<PortalContext | null> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims || !isPatientClaims(claims.claims)) return null;
  const { data } = await supabase.rpc("portal_profiles");
  const p = data as { self: string; active: string; profiles: PortalProfile[] } | null;
  if (!p?.active) return null;
  const { data: patient } = await createAdminClient()
    .from("patients")
    .select("id, business_id, registered_branch_id, full_name, code, phone, email")
    .eq("id", p.active)
    .single();
  return patient ? { supabase, selfId: p.self, patientId: p.active, profiles: p.profiles ?? [], patient } : null;
}

export type PortalSettings = { rescheduleMinHours: number; cancelMinHours: number; advancePaise: number; shopEnabled: boolean };

export async function portalSettings(businessId: string): Promise<PortalSettings> {
  const { data } = await createAdminClient()
    .from("settings")
    .select("key, value")
    .eq("business_id", businessId)
    .is("branch_id", null)
    .in("key", ["portal.reschedule_min_hours", "portal.cancel_min_hours", "portal.advance_paise", "shop.enabled"]);
  const v = Object.fromEntries((data ?? []).map((r) => [r.key, r.value]));
  const num = (x: unknown, d: number) => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : d);
  return {
    rescheduleMinHours: num(v["portal.reschedule_min_hours"], 12),
    cancelMinHours: num(v["portal.cancel_min_hours"], 12),
    advancePaise: num(v["portal.advance_paise"], 0),
    shopEnabled: v["shop.enabled"] !== false,
  };
}

/** Hours from now until a moment (negative when past). */
export const hoursUntil = (iso: string) => (new Date(iso).getTime() - Date.now()) / 3_600_000;

export const fmtWhen = (iso: string, tz = "Asia/Kolkata") => ({
  day: new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso)),
  time: new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(iso)).toLowerCase(),
});
