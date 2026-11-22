"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { COMMISSION_SOURCES, PAYOUT_METHODS } from "@/config/commissions";
import { sopError } from "@/config/sop";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";

const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
type Result = { error?: string; id?: string; count?: number };
const done = (r: Result = {}): Result => (revalidatePath("/commissions"), r);

const profileInput = z.object({
  name: z.string().trim().min(2, "Name the profile (e.g. Counsellor package sales 5%).").max(120),
  source: z.enum(Object.keys(COMMISSION_SOURCES) as [string, ...string[]]),
  calc: z.enum(["percent", "fixed"]),
  base: z.enum(["gross", "net"]),
  rate: z.number().min(0, "Rate can't be negative."),
  tiers: z.array(z.object({ from_paise: z.number().int().min(0), rate: z.number().min(0) })).max(10),
  effectiveFrom: day,
  effectiveTo: day.nullable(),
  branchIds: z.array(uuid),
  refIds: z.array(uuid),
  roleKeys: z.array(z.string().max(40)),
  staffIds: z.array(uuid),
  notes: z.string().trim().max(1000),
});
export type ProfileInput = z.infer<typeof profileInput>;

/** New profiles start as Draft; activate when the rule is checked (Draft → Active → Inactive → Archived). */
export async function saveProfile(id: string | null, raw: ProfileInput): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "commissions", "edit")) return { error: "Only an admin can set incentive rules." };
  const parsed = profileInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the profile." };
  const v = parsed.data;
  if (v.calc === "percent" && (v.rate > 100 || v.tiers.some((t) => t.rate > 100))) return { error: "A percentage can't be above 100." };
  if (v.effectiveTo && v.effectiveTo < v.effectiveFrom) return { error: "The end date is before the start date." };
  const row = {
    name: v.name,
    source: v.source,
    calc: v.calc,
    base: v.base,
    rate: v.rate,
    tiers: [...v.tiers].sort((a, b) => a.from_paise - b.from_paise),
    effective_from: v.effectiveFrom,
    effective_to: v.effectiveTo,
    branch_ids: v.branchIds,
    ref_ids: v.refIds,
    role_keys: v.roleKeys,
    staff_ids: v.staffIds,
    notes: v.notes || null,
  };
  const supabase = await createClient();
  if (id) {
    const { error } = await supabase.from("commission_profiles").update(row).eq("id", uuid.parse(id));
    return error ? { error: sopError(error, "Couldn't save the profile.") } : done({ id });
  }
  const { data, error } = await supabase.from("commission_profiles").insert({ ...row, business_id: ctx.staff.businessId, created_by: ctx.staff.id }).select("id").single();
  return error || !data ? { error: sopError(error, "Couldn't save the profile.") } : done({ id: data.id });
}

export async function setProfileStatus(id: string, status: "draft" | "active" | "inactive" | "archived"): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "commissions", "edit")) return { error: "Only an admin can change incentive rules." };
  const supabase = await createClient();
  const { error } = await supabase.from("commission_profiles").update({ status }).eq("id", uuid.parse(id));
  return error ? { error: sopError(error, "Couldn't update the profile.") } : done();
}

export async function recalculate(from: string, to: string): Promise<Result> {
  await requireStaff();
  if (!day.safeParse(from).success || !day.safeParse(to).success) return { error: "Choose the dates." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("recalculate_commissions", { p_from: from, p_to: to });
  return error ? { error: sopError(error, "Couldn't recalculate.") } : done({ count: data ?? 0 });
}

export async function recordPayout(staffId: string, upTo: string, method: string, reference: string, notes: string): Promise<Result> {
  await requireStaff();
  if (!day.safeParse(upTo).success) return { error: "Choose the date." };
  if (!(method in PAYOUT_METHODS)) return { error: "Choose how it was paid." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_commission_payout", {
    p_staff: uuid.parse(staffId),
    p_to: upTo,
    p_method: method,
    p_reference: reference.slice(0, 120),
    p_notes: notes.slice(0, 500),
  });
  return error ? { error: sopError(error, "Couldn't record the payout.") } : done({ id: data ?? undefined });
}

export async function saveTarget(staffId: string, month: string, metric: "sales" | "performed", targetPaise: number): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "commissions", "edit")) return { error: "Only an admin can set targets." };
  if (!/^\d{4}-\d{2}$/.test(month)) return { error: "Choose the month." };
  if (!(targetPaise >= 0)) return { error: "Enter the target amount." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("staff_targets")
    .upsert(
      { business_id: ctx.staff.businessId, staff_id: uuid.parse(staffId), month: `${month}-01`, metric, target_paise: Math.round(targetPaise), set_by: ctx.staff.id },
      { onConflict: "staff_id,month,metric" },
    );
  return error ? { error: sopError(error, "Couldn't save the target.") } : done();
}
