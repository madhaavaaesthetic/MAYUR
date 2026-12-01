"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { normalizeIndianPhone } from "@/lib/utils";

export type FormState = { error?: string; ok?: string };

const time = z.string().regex(/^\d{2}:\d{2}$/);
const blank = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v.trim() : "";
  return s === "" ? null : s;
};

/** settings.edit holder (super admins always), or null. RLS enforces the same rule on every write. */
async function settingsEditor() {
  const ctx = await requireStaff();
  return can(ctx, "settings", "edit") ? ctx : null;
}
const DENIED = { error: "You don't have permission to change settings." };

// ───────── Branch details ─────────

const branchSchema = z.object({
  name: z.string().trim().min(2, "Enter the branch name."),
  invoice_prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9/-]{2,16}$/, "Invoice prefix: 2–16 letters, digits, / or -."),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[0-9]{2}[A-Z0-9]{13}$/, "GSTIN is 15 characters and starts with the 2-digit state code.")
    .nullable(),
  phone: z.string().nullable(),
  email: z.string().trim().toLowerCase().email("Enter a valid email.").nullable(),
});

export async function updateBranch(branchId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await settingsEditor())) return DENIED;
  const rawPhone = blank(formData.get("phone"));
  const phone = rawPhone ? normalizeIndianPhone(rawPhone) : null;
  if (rawPhone && !phone) return { error: "Enter a valid 10-digit Indian phone number." };

  const parsed = branchSchema.safeParse({
    name: formData.get("name"),
    invoice_prefix: formData.get("invoice_prefix"),
    gstin: blank(formData.get("gstin")),
    phone,
    email: blank(formData.get("email")),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createClient();
  const { data: current } = await supabase.from("branches").select("address").eq("id", branchId).maybeSingle();
  if (!current) return { error: "Branch not found." };
  const address = {
    ...((current.address ?? {}) as Record<string, unknown>),
    line1: blank(formData.get("line1")),
    locality: blank(formData.get("locality")),
    city: blank(formData.get("city")),
    state: blank(formData.get("state")),
    postal_code: blank(formData.get("postal_code")),
  };
  const { error } = await supabase.from("branches").update({ ...parsed.data, address }).eq("id", branchId);
  if (error) return { error: error.code === "23505" ? "That value is already used by another branch." : "Couldn't save the branch." };
  revalidatePath(`/settings/branches/${branchId}`);
  return { ok: "Branch details saved." };
}

// ───────── Weekly hours + breaks ─────────

export async function saveHours(branchId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await settingsEditor())) return DENIED;
  const hours = [];
  const breaks = [];
  for (let day = 0; day < 7; day++) {
    const closed = formData.get(`closed_${day}`) === "on";
    const opens = String(formData.get(`opens_${day}`) ?? "");
    const closes = String(formData.get(`closes_${day}`) ?? "");
    const bStart = String(formData.get(`break_start_${day}`) ?? "");
    const bEnd = String(formData.get(`break_end_${day}`) ?? "");
    if (closed) {
      hours.push({ branch_id: branchId, weekday: day, is_closed: true, opens_at: null, closes_at: null });
      continue;
    }
    if (!time.safeParse(opens).success || !time.safeParse(closes).success || closes <= opens) {
      return { error: `Check the opening hours on day ${day + 1}: closing must be after opening.` };
    }
    hours.push({ branch_id: branchId, weekday: day, is_closed: false, opens_at: opens, closes_at: closes });
    if (bStart || bEnd) {
      if (!time.safeParse(bStart).success || !time.safeParse(bEnd).success || bEnd <= bStart || bStart <= opens || bEnd >= closes) {
        return { error: `Check the break on day ${day + 1}: it must sit inside opening hours.` };
      }
      breaks.push({ branch_id: branchId, weekday: day, starts_at: bStart, ends_at: bEnd, label: "Break" });
    }
  }

  const supabase = await createClient();
  const { error: hoursError } = await supabase.from("working_hours").upsert(hours, { onConflict: "branch_id,weekday" });
  if (hoursError) return { error: "Couldn't save the hours." };
  const { error: delError } = await supabase.from("working_hour_breaks").delete().eq("branch_id", branchId);
  if (delError) return { error: "Couldn't update the breaks." };
  if (breaks.length) {
    const { error } = await supabase.from("working_hour_breaks").insert(breaks);
    if (error) return { error: "Couldn't save the breaks." };
  }
  revalidatePath(`/settings/branches/${branchId}`);
  return { ok: "Hours saved." };
}

// ───────── Rooms & holidays ─────────

export async function addRoom(branchId: string, formData: FormData) {
  if (!(await settingsEditor())) return;
  const name = String(formData.get("name") ?? "").trim();
  const spaceType = String(formData.get("space_type") ?? "procedure");
  if (name.length < 2) return;
  const supabase = await createClient();
  await supabase.from("rooms").insert({ branch_id: branchId, name, space_type: spaceType });
  revalidatePath(`/settings/branches/${branchId}`);
}

export async function setRoomActive(branchId: string, roomId: string, active: boolean) {
  if (!(await settingsEditor())) return;
  const supabase = await createClient();
  await supabase.from("rooms").update({ is_active: active }).eq("id", roomId);
  revalidatePath(`/settings/branches/${branchId}`);
}

export async function addHoliday(branchId: string, formData: FormData) {
  if (!(await settingsEditor())) return;
  const date = String(formData.get("date") ?? "");
  const label = String(formData.get("label") ?? "").trim() || "Closed";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const supabase = await createClient();
  await supabase.from("holidays").upsert({ branch_id: branchId, date, label }, { onConflict: "branch_id,date" });
  revalidatePath(`/settings/branches/${branchId}`);
}

export async function removeHoliday(branchId: string, holidayId: string) {
  if (!(await settingsEditor())) return;
  const supabase = await createClient();
  await supabase.from("holidays").delete().eq("id", holidayId);
  revalidatePath(`/settings/branches/${branchId}`);
}

// ───────── New branch (super admin) ─────────

export async function createBranch(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireStaff();
  if (!ctx.isSuperAdmin) return { error: "Only a super admin can add branches." };
  const code = String(formData.get("code") ?? "").trim().toUpperCase();
  const name = String(formData.get("name") ?? "").trim();
  if (!/^[A-Z0-9]{2,6}$/.test(code)) return { error: "Branch code: 2–6 capital letters or digits (it prefixes patient numbers)." };
  if (name.length < 2) return { error: "Enter the branch name." };

  const supabase = await createClient();
  const { data: branch, error } = await supabase
    .from("branches")
    .insert({ business_id: ctx.staff.businessId, code, name, invoice_prefix: `MAY/${code}` })
    .select("id")
    .single();
  if (error) return { error: error.code === "23505" ? "That branch code is already used." : "Couldn't add the branch." };

  // Start from the home branch's timetable so the new branch is bookable straight away; edit as needed.
  const [{ data: hours }, { data: breaks }] = await Promise.all([
    supabase.from("working_hours").select("weekday, is_closed, opens_at, closes_at").eq("branch_id", ctx.staff.homeBranchId),
    supabase.from("working_hour_breaks").select("weekday, starts_at, ends_at, label").eq("branch_id", ctx.staff.homeBranchId),
  ]);
  if (hours?.length) await supabase.from("working_hours").insert(hours.map((h) => ({ ...h, branch_id: branch.id })));
  if (breaks?.length) await supabase.from("working_hour_breaks").insert(breaks.map((b) => ({ ...b, branch_id: branch.id })));

  revalidatePath("/settings");
  redirect(`/settings/branches/${branch.id}`);
}

// ───────── Business booking rules (super admin) ─────────

const RULES = {
  "booking.slot_minutes": { min: 5, max: 240 },
  "booking.slot_capacity": { min: 1, max: 20 },
  "booking.days_ahead": { min: 1, max: 365 },
  "booking.min_notice_minutes": { min: 0, max: 2880 },
  "booking.no_show_grace_minutes": { min: 15, max: 1440 },
  "promo.free_consultation_weekday": { min: -1, max: 6 },
} as const;

const FLAGS = ["billing.round_to_rupee", "packages.signoff_otp", "commissions.enabled"] as const;

export async function saveBookingRules(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireStaff();
  if (!ctx.isSuperAdmin) return { error: "Only a super admin can change booking rules." };
  const rows = [];
  for (const [key, range] of Object.entries(RULES)) {
    const n = Number(formData.get(key));
    if (!Number.isInteger(n) || n < range.min || n > range.max) return { error: `Check “${key}”: whole number from ${range.min} to ${range.max}.` };
    rows.push({ business_id: ctx.staff.businessId, branch_id: null, key, value: n as number | boolean });
  }
  // On/off switches (checkboxes: present = on).
  for (const key of FLAGS) rows.push({ business_id: ctx.staff.businessId, branch_id: null, key, value: formData.get(key) === "on" });
  const supabase = await createClient();
  for (const row of rows) {
    const { data: existing } = await supabase.from("settings").select("id").is("branch_id", null).eq("key", row.key).maybeSingle();
    const { error } = existing
      ? await supabase.from("settings").update({ value: row.value }).eq("id", existing.id)
      : await supabase.from("settings").insert(row);
    if (error) return { error: "Couldn't save the booking rules." };
  }
  revalidatePath("/settings");
  return { ok: "Booking rules saved." };
}

const HR_RULES = {
  "hr.leave_days_per_year": { min: 0, max: 60 },
  "hr.leave_year_start_month": { min: 1, max: 12 },
  "hr.planned_leave_notice_days": { min: 0, max: 30 },
  "hr.report_minutes_before_opening": { min: 0, max: 60 },
  "hr.grace_minutes": { min: 0, max: 60 },
} as const;

/** Leave allowance and attendance rules (clinic form "Leave rules"; staff rules §1, §7). */
export async function saveHrRules(_prev: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireStaff();
  if (!ctx.isSuperAdmin) return { error: "Only a super admin can change HR rules." };
  const rows: { key: string; value: number | boolean }[] = [];
  for (const [key, range] of Object.entries(HR_RULES)) {
    const n = Number(formData.get(key));
    if (!Number.isInteger(n) || n < range.min || n > range.max) return { error: `Check “${key}”: whole number from ${range.min} to ${range.max}.` };
    rows.push({ key, value: n });
  }
  rows.push({ key: "hr.leave_prorate_joiners", value: formData.get("hr.leave_prorate_joiners") === "on" });
  const supabase = await createClient();
  for (const row of rows) {
    const { data: existing } = await supabase.from("settings").select("id").is("branch_id", null).eq("key", row.key).maybeSingle();
    const { error } = existing
      ? await supabase.from("settings").update({ value: row.value }).eq("id", existing.id)
      : await supabase.from("settings").insert({ business_id: ctx.staff.businessId, branch_id: null, key: row.key, value: row.value });
    if (error) return { error: "Couldn't save the HR rules." };
  }
  revalidatePath("/settings");
  revalidatePath("/hr");
  return { ok: "HR rules saved." };
}

/** Patient portal rules: notice for online reschedule / cancel, optional booking advance, shop on/off. */
export async function savePortalSettings(v: { rescheduleHours: number; cancelHours: number; advanceRupees: number; shopEnabled: boolean }): Promise<{ error?: string; ok?: string }> {
  const ctx = await requireStaff();
  if (!ctx.isSuperAdmin) return { error: "Only a super admin can change portal rules." };
  const hours = (n: number) => Number.isInteger(n) && n >= 0 && n <= 168;
  if (!hours(v.rescheduleHours) || !hours(v.cancelHours)) return { error: "Hours must be whole numbers from 0 to 168." };
  if (!(v.advanceRupees >= 0 && v.advanceRupees <= 50000)) return { error: "The advance must be between ₹0 and ₹50,000." };
  const rows: { key: string; value: number | boolean }[] = [
    { key: "portal.reschedule_min_hours", value: v.rescheduleHours },
    { key: "portal.cancel_min_hours", value: v.cancelHours },
    { key: "portal.advance_paise", value: Math.round(v.advanceRupees * 100) },
    { key: "shop.enabled", value: v.shopEnabled },
  ];
  const supabase = await createClient();
  for (const r of rows) {
    const { data: existing } = await supabase.from("settings").select("id").is("branch_id", null).eq("key", r.key).maybeSingle();
    const { error } = existing
      ? await supabase.from("settings").update({ value: r.value }).eq("id", existing.id)
      : await supabase.from("settings").insert({ business_id: ctx.staff.businessId, branch_id: null, key: r.key, value: r.value });
    if (error) return { error: "Couldn't save the portal rules." };
  }
  revalidatePath("/settings");
  return { ok: "Portal rules saved." };
}
