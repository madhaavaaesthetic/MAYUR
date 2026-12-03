"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { packageCode, packageSessions, rupeesToPaise, serviceCode } from "@/lib/catalog";
import { createClient } from "@/lib/supabase/server";
import { uuidv7 } from "@/lib/utils";

type Result = { error?: string };
const NO_PERMISSION = "You don't have permission to edit services or prices.";

const uuid = z.string().uuid();
const gst = z.number().min(0, "GST must be 0–40%.").max(40, "GST must be 0–40%.");
const minutes = z.number().int("Minutes must be a whole number.").min(5, "Minutes must be 5–720.").max(720, "Minutes must be 5–720.");
const prices = z.record(z.string(), z.string().max(20));

// Only what changed is sent (every write is in the activity log): leave a field out to keep it.
const row = z.object({ id: uuid, gst: gst.optional(), active: z.boolean().optional(), duration: minutes.optional(), prices });
export type CatalogRowValues = z.infer<typeof row>;

/** Branch prices from the form: "" removes the price (the branch doesn't offer it). Only the editor's branches. */
function parsePrices(raw: Record<string, string>, branchIds: string[]) {
  const set: { branch_id: string; price_paise: number }[] = [];
  const clear: string[] = [];
  for (const [branchId, text] of Object.entries(raw)) {
    if (!branchIds.includes(branchId)) continue;
    const paise = rupeesToPaise(text);
    if (Number.isNaN(paise)) return { error: "Prices must be in rupees, e.g. 4500 or 4500.50." } as const;
    if (paise === null) clear.push(branchId);
    else set.push({ branch_id: branchId, price_paise: paise });
  }
  return { set, clear } as const;
}

/**
 * Auto-save of the Services / Packages tables: only the rows that changed since the last save.
 * No revalidatePath: the table keeps its own state, and every other page reads fresh data on navigation.
 */
export async function saveCatalogRows(kind: "service" | "package", raw: CatalogRowValues[]): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "catalog", "edit")) return { error: NO_PERMISSION };
  const parsed = z.array(row).max(500).safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the values." };
  const supabase = await createClient();
  const branchIds = ctx.branches.map((b) => b.id);

  for (const r of parsed.data) {
    const p = parsePrices(r.prices, branchIds);
    if ("error" in p) return { error: p.error };
    const fields = { ...(r.gst !== undefined && { gst_rate: r.gst }), ...(r.active !== undefined && { is_active: r.active }) };
    if (kind === "service") {
      const values = { ...fields, ...(r.duration !== undefined && { duration_minutes: r.duration }) };
      if (Object.keys(values).length) {
        const { error } = await supabase.from("services").update(values).eq("id", r.id);
        if (error) return { error: "Couldn't save the changes." };
      }
      if (p.set.length) {
        const { error: e } = await supabase.from("service_branch_prices").upsert(p.set.map((x) => ({ service_id: r.id, ...x })), { onConflict: "service_id,branch_id" });
        if (e) return { error: "Couldn't save the prices." };
      }
      if (p.clear.length) {
        const { error: e } = await supabase.from("service_branch_prices").delete().eq("service_id", r.id).in("branch_id", p.clear);
        if (e) return { error: "Couldn't remove the price." };
      }
    } else {
      if (Object.keys(fields).length) {
        const { error } = await supabase.from("packages").update(fields).eq("id", r.id);
        if (error) return { error: "Couldn't save the changes." };
      }
      if (p.set.length) {
        const { error: e } = await supabase.from("package_branch_prices").upsert(p.set.map((x) => ({ package_id: r.id, ...x })), { onConflict: "package_id,branch_id" });
        if (e) return { error: "Couldn't save the prices." };
      }
      if (p.clear.length) {
        const { error: e } = await supabase.from("package_branch_prices").delete().eq("package_id", r.id).in("branch_id", p.clear);
        if (e) return { error: "Couldn't remove the price." };
      }
    }
  }
  return {};
}

const newService = z.object({
  name: z.string().trim().min(2, "Give the service a name.").max(120),
  categoryId: uuid,
  duration: minutes,
  gst,
  prices,
});

/** A new treatment: shows at once in Services, in the package session picker, in booking and in billing. */
export async function createService(raw: z.input<typeof newService>): Promise<Result & { id?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "catalog", "edit")) return { error: NO_PERMISSION };
  const parsed = newService.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the details." };
  const v = parsed.data;
  const p = parsePrices(v.prices, ctx.branches.map((b) => b.id));
  if ("error" in p) return { error: p.error };
  const supabase = await createClient();

  const { data: existing } = await supabase.from("services").select("code, name");
  if ((existing ?? []).some((s) => s.name.trim().toLowerCase() === v.name.toLowerCase())) return { error: `There is already a service called “${v.name}”.` };
  const id = uuidv7();
  const { error } = await supabase.from("services").insert({
    id,
    business_id: ctx.staff.businessId,
    category_id: v.categoryId,
    code: serviceCode(v.name, (existing ?? []).map((s) => s.code)),
    name: v.name,
    duration_minutes: v.duration,
    gst_rate: v.gst,
    is_active: true,
  });
  if (error) return { error: error.code === "23505" ? "That name is too close to an existing service's code. Try another name." : "Couldn't add the service." };
  if (p.set.length) {
    const { error: e } = await supabase.from("service_branch_prices").insert(p.set.map((x) => ({ service_id: id, ...x })));
    if (e) return { id, error: "The service was added, but its prices couldn't be saved. Enter them in the table." };
  }
  revalidatePath("/catalog");
  return { id };
}

const newPackage = z.object({
  name: z.string().trim().min(2, "Give the package a name.").max(120),
  serviceId: uuid,
  sessions: z.number().int().min(1, "1–100 sessions.").max(100, "1–100 sessions."),
  gapDays: z.number().int().min(0, "Gap must be 0–365 days.").max(365, "Gap must be 0–365 days."),
  validityDays: z.number().int().min(1).max(3650).nullable(),
  gst,
  prices,
});

/**
 * A new package of one treatment: its session plan is created with it (n sessions of that treatment,
 * gapDays apart), so the package and its treatment are linked from the start. Starts inactive until
 * priced, like the website drafts.
 */
export async function createPackage(raw: z.input<typeof newPackage>): Promise<Result & { id?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "catalog", "edit")) return { error: NO_PERMISSION };
  const parsed = newPackage.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the details." };
  const v = parsed.data;
  const p = parsePrices(v.prices, ctx.branches.map((b) => b.id));
  if ("error" in p) return { error: p.error };
  const supabase = await createClient();

  const [{ data: service }, { data: existing }] = await Promise.all([
    supabase.from("services").select("id, code, name, category_id").eq("id", v.serviceId).maybeSingle(),
    supabase.from("packages").select("code, name"),
  ]);
  if (!service) return { error: "Choose the treatment this package is for." };
  if ((existing ?? []).some((x) => x.name.trim().toLowerCase() === v.name.toLowerCase())) return { error: `There is already a package called “${v.name}”.` };

  const id = uuidv7();
  const { error } = await supabase.from("packages").insert({
    id,
    business_id: ctx.staff.businessId,
    category_id: service.category_id,
    code: packageCode(v.name, service.code, (existing ?? []).map((x) => x.code)),
    name: v.name,
    total_sessions: v.sessions,
    validity_days: v.validityDays,
    gst_rate: v.gst,
    is_active: p.set.length > 0,
  });
  if (error) return { error: error.code === "23505" ? "That name is too close to an existing package's code. Try another name." : "Couldn't add the package." };

  const templates = packageSessions(service.name, v.sessions, v.gapDays).map((s) => ({ id: uuidv7(), package_id: id, seq: s.seq, name: s.name, gap_days: s.gapDays }));
  const { error: tErr } = await supabase.from("package_session_templates").insert(templates);
  const { error: lErr } = tErr
    ? { error: tErr }
    : await supabase.from("package_session_template_services").insert(templates.map((t) => ({ template_id: t.id, service_id: service.id })));
  if (p.set.length) await supabase.from("package_branch_prices").insert(p.set.map((x) => ({ package_id: id, ...x })));
  revalidatePath("/catalog");
  if (tErr || lErr) return { id, error: "The package was added, but its session plan couldn't be created. Open it and save the sessions." };
  return { id };
}
