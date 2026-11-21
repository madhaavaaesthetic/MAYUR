"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { sopError } from "@/config/sop";

const uuid = z.string().uuid();
const kind = z.enum(["opening", "midday", "closing"]);
type Result = { error?: string };
const done = (): Result => (revalidatePath("/operations"), {});

export async function tickChecklist(branchId: string, k: string, templateId: string, value: boolean, note: string): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("tick_checklist_item", { p_branch: uuid.parse(branchId), p_kind: kind.parse(k), p_template: uuid.parse(templateId), p_done: value, p_note: note.slice(0, 300) });
  return error ? { error: sopError(error, "Couldn't update the checklist.") } : done();
}

export async function signOffChecklist(branchId: string, k: string): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("sign_off_checklist", { p_branch: uuid.parse(branchId), p_kind: kind.parse(k) });
  return error ? { error: sopError(error, "Couldn't sign off.") } : done();
}

const checkItems = z.object({
  condition: z.enum(["yes", "no"]),
  electrical: z.enum(["yes", "no"]),
  accessories: z.enum(["yes", "no"]),
  cleaned: z.enum(["yes", "no"]),
  calibration: z.enum(["yes", "no"]),
  log_updated: z.enum(["yes", "no"]),
  malfunctions: z.enum(["yes", "no", "na"]),
});

export async function recordEquipmentCheck(equipmentId: string, items: z.infer<typeof checkItems>, note: string): Promise<Result> {
  await requireStaff();
  const parsed = checkItems.safeParse(items);
  if (!parsed.success) return { error: "Answer every checklist item." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("record_equipment_check", { p_equipment: uuid.parse(equipmentId), p_items: parsed.data, p_note: note.slice(0, 500) });
  if (error) return { error: sopError(error, "Couldn't save the check.") };
  revalidatePath(`/operations/equipment/${equipmentId}`);
  return done();
}

export async function addEquipmentEvent(equipmentId: string, input: { kind: string; detail: string; vendor: string; costRupees: string; on: string }): Promise<Result> {
  await requireStaff();
  const k = z.enum(["malfunction", "repair", "service", "calibration", "retired", "note"]).safeParse(input.kind);
  if (!k.success || input.detail.trim().length < 3) return { error: "Describe what happened." };
  const cost = input.costRupees.trim() ? Math.round(Number(input.costRupees) * 100) : null;
  if (cost !== null && (!Number.isFinite(cost) || cost < 0)) return { error: "Check the cost." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("report_equipment_event", {
    p_equipment: uuid.parse(equipmentId),
    p_kind: k.data,
    p_detail: input.detail.trim().slice(0, 1000),
    p_vendor: input.vendor.trim().slice(0, 120),
    p_cost: cost as number,
    p_on: (/^\d{4}-\d{2}-\d{2}$/.test(input.on) ? input.on : null) as string,
  });
  if (error) return { error: sopError(error, "Couldn't save the entry.") };
  revalidatePath(`/operations/equipment/${equipmentId}`);
  return done();
}

const machine = z.object({
  name: z.string().trim().min(2, "Name the machine.").max(80),
  kind: z.string().trim().toLowerCase().max(40),
  serialNo: z.string().trim().max(80),
  manufacturer: z.string().trim().max(80),
  model: z.string().trim().max(80),
  installedOn: z.string(),
  serviceIntervalDays: z.string(),
  calibrationIntervalDays: z.string(),
  serviceVendor: z.string().trim().max(120),
});
const days = (v: string) => (/^\d+$/.test(v) && Number(v) > 0 ? Number(v) : null);

/** Center Head adds or edits a machine in the branch equipment register. */
export async function saveMachine(branchId: string, equipmentId: string | null, raw: z.infer<typeof machine>): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "operations", "approve") && !can(ctx, "settings", "edit")) return { error: "Only the Center Head maintains the equipment register." };
  const parsed = machine.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the details." };
  const v = parsed.data;
  const row = {
    name: v.name,
    kind: v.kind || null,
    serial_no: v.serialNo || null,
    manufacturer: v.manufacturer || null,
    model: v.model || null,
    installed_on: /^\d{4}-\d{2}-\d{2}$/.test(v.installedOn) ? v.installedOn : null,
    service_interval_days: days(v.serviceIntervalDays),
    calibration_interval_days: days(v.calibrationIntervalDays),
    service_vendor: v.serviceVendor || null,
  };
  const supabase = await createClient();
  const { error } = equipmentId
    ? await supabase.from("equipment").update(row).eq("id", uuid.parse(equipmentId))
    : await supabase.from("equipment").insert({ ...row, branch_id: uuid.parse(branchId) });
  if (error) return { error: error.code === "23505" ? "A machine with that name already exists at this branch." : "Couldn't save the machine." };
  if (equipmentId) revalidatePath(`/operations/equipment/${equipmentId}`);
  return done();
}

export async function addSterilisationCycle(branchId: string, input: { cycleNo: string; method: string; load: string; expiresOn: string; indicatorOk: boolean; notes: string }): Promise<Result> {
  const ctx = await requireStaff();
  const m = z.enum(["autoclave", "chemical", "dry_heat", "uv", "other"]).safeParse(input.method);
  if (!m.success || !input.cycleNo.trim() || !input.load.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(input.expiresOn)) return { error: "Fill in cycle number, method, load and expiry." };
  const supabase = await createClient();
  const { error } = await supabase.from("sterilisation_cycles").insert({
    business_id: ctx.staff.businessId,
    branch_id: uuid.parse(branchId),
    cycle_no: input.cycleNo.trim().toUpperCase().slice(0, 40),
    method: m.data,
    load_description: input.load.trim().slice(0, 300),
    expires_on: input.expiresOn,
    indicator_ok: input.indicatorOk,
    notes: input.notes.trim().slice(0, 300) || null,
    recorded_by: ctx.staff.id,
  });
  if (error) return { error: error.code === "23505" ? "That cycle number is already in the register." : "Couldn't save. Only clinical staff record sterilisation." };
  return done();
}

export async function addWasteLog(branchId: string, input: { logDate: string; category: string; quantityKg: string; bags: string; handedTo: string; manifestNo: string; notes: string }): Promise<Result> {
  const ctx = await requireStaff();
  const c = z.enum(["yellow", "red", "white", "blue", "general"]).safeParse(input.category);
  const qty = Number(input.quantityKg);
  if (!c.success || !(qty > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(input.logDate)) return { error: "Fill in date, colour category and weight." };
  const supabase = await createClient();
  const { error } = await supabase.from("biomedical_waste_logs").insert({
    business_id: ctx.staff.businessId,
    branch_id: uuid.parse(branchId),
    log_date: input.logDate,
    category: c.data,
    quantity_kg: qty,
    bags: /^\d+$/.test(input.bags) ? Number(input.bags) : null,
    handed_to: input.handedTo.trim().slice(0, 120) || null,
    manifest_no: input.manifestNo.trim().slice(0, 60) || null,
    notes: input.notes.trim().slice(0, 300) || null,
    recorded_by: ctx.staff.id,
  });
  return error ? { error: "Couldn't save the entry." } : done();
}

export async function reportIssue(branchId: string, input: { kind: string; description: string; equipmentId: string }): Promise<Result> {
  await requireStaff();
  const k = z.enum(["damage", "malfunction", "shortage", "operational", "suggestion", "other"]).safeParse(input.kind);
  if (!k.success || input.description.trim().length < 5) return { error: "Describe the issue." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("report_issue", {
    p_branch: uuid.parse(branchId),
    p_kind: k.data,
    p_description: input.description.trim().slice(0, 1000),
    p_equipment: (input.equipmentId ? uuid.parse(input.equipmentId) : null) as string,
    p_product: null as unknown as string,
  });
  return error ? { error: sopError(error, "Couldn't send the report.") } : done();
}

export async function resolveIssue(issueId: string, status: "acknowledged" | "resolved", resolution: string): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_issue", { p_issue: uuid.parse(issueId), p_status: status, p_resolution: resolution.slice(0, 500) });
  return error ? { error: sopError(error, "Couldn't update the issue.") } : done();
}

export async function requestStock(branchId: string, items: { name: string; qty: string; note: string }[], notes: string): Promise<Result> {
  await requireStaff();
  const clean = items.filter((i) => i.name.trim()).map((i) => ({ name: i.name.trim().slice(0, 120), qty: i.qty.trim().slice(0, 20), note: i.note.trim().slice(0, 200) }));
  if (!clean.length) return { error: "Add at least one item." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_stock", { p_branch: uuid.parse(branchId), p_items: clean, p_notes: notes.slice(0, 300) });
  return error ? { error: sopError(error, "Couldn't send the request.") } : done();
}

export async function saveEmergencyContact(branchId: string, input: { id: string | null; kind: string; label: string; phone: string }): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "operations", "approve")) return { error: "Only the Center Head edits emergency contacts." };
  const k = z.enum(["ambulance", "hospital", "doctor", "fire", "police", "other"]).safeParse(input.kind);
  if (!k.success || !input.label.trim() || input.phone.trim().length < 3) return { error: "Fill in the name and number." };
  const supabase = await createClient();
  const row = { kind: k.data, label: input.label.trim().slice(0, 80), phone: input.phone.trim().slice(0, 30) };
  const { error } = input.id
    ? await supabase.from("branch_emergency_contacts").update(row).eq("id", uuid.parse(input.id))
    : await supabase.from("branch_emergency_contacts").insert({ ...row, branch_id: uuid.parse(branchId) });
  return error ? { error: "Couldn't save the contact." } : done();
}
