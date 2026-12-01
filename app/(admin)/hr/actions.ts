"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { sopError } from "@/config/sop";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
type Result = { error?: string };
const done = (): Result => (revalidatePath("/hr"), {});

export async function checkIn(branchId: string): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("check_in", { p_branch: uuid.parse(branchId) });
  return error ? { error: sopError(error, "Couldn't check in.") } : done();
}

export async function checkOut(handover: string): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("check_out", { p_handover: handover.slice(0, 1000) });
  return error ? { error: sopError(error, "Couldn't check out.") } : done();
}

export async function toggleBreak(batch: number): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("toggle_break", { p_batch: (batch === 2 ? 2 : 1) as number });
  return error ? { error: sopError(error, "Couldn't update your break.") } : done();
}

export async function requestLeave(input: { from: string; to: string; kind: string; reason: string }): Promise<Result> {
  await requireStaff();
  if (!date.safeParse(input.from).success || !date.safeParse(input.to).success) return { error: "Choose the dates." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_leave", { p_from: input.from, p_to: input.to, p_kind: input.kind, p_reason: input.reason.slice(0, 500) });
  return error ? { error: sopError(error, "Couldn't send the request.") } : done();
}

export async function decideLeave(id: string, status: "approved" | "rejected" | "cancelled", note: string): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_leave", { p_request: uuid.parse(id), p_status: status, p_note: note.slice(0, 300) });
  return error ? { error: sopError(error, "Couldn't update the request.") } : done();
}

export async function requestShiftChange(input: { date: string; current: string; requested: string; swapWith: string; reason: string }): Promise<Result> {
  await requireStaff();
  if (!date.safeParse(input.date).success || !input.current.trim() || !input.requested.trim()) return { error: "Fill in the date and both shifts." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_shift_change", {
    p_date: input.date,
    p_current: input.current.slice(0, 60),
    p_requested: input.requested.slice(0, 60),
    p_swap: (input.swapWith || null) as string,
    p_reason: input.reason.slice(0, 300),
  });
  return error ? { error: sopError(error, "Couldn't send the request.") } : done();
}

export async function decideShiftChange(id: string, status: "approved" | "rejected" | "cancelled"): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_shift_change", { p_request: uuid.parse(id), p_status: status });
  return error ? { error: sopError(error, "Couldn't update the request.") } : done();
}

export async function recordTraining(input: { staffId: string; kind: string; title: string; equipmentKind: string; trainer: string; trainedOn: string; validUntil: string; competency: string; notes: string }): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "hr", "edit")) return { error: "Only HR records training." };
  if (!input.title.trim() || !input.trainer.trim() || !date.safeParse(input.trainedOn).success) return { error: "Fill in the training, trainer and date." };
  if (input.kind === "equipment" && !input.equipmentKind.trim()) return { error: "Which machine type does this training cover?" };
  const supabase = await createClient();
  const { error } = await supabase.from("training_records").insert({
    business_id: ctx.staff.businessId,
    staff_id: uuid.parse(input.staffId),
    kind: input.kind,
    title: input.title.trim().slice(0, 160),
    equipment_kind: input.kind === "equipment" ? input.equipmentKind.trim().toLowerCase().slice(0, 40) : null,
    trainer: input.trainer.trim().slice(0, 120),
    trained_on: input.trainedOn,
    valid_until: date.safeParse(input.validUntil).success ? input.validUntil : null,
    competency: input.competency === "needs_support" ? "needs_support" : "competent",
    notes: input.notes.trim().slice(0, 500) || null,
    recorded_by: ctx.staff.id,
  });
  return error ? { error: "Couldn't save the training record." } : done();
}

export async function setReportingManager(staffId: string, managerId: string): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "hr", "edit") && !can(ctx, "staff", "edit")) return { error: "Only HR changes reporting managers." };
  if (managerId && managerId === staffId) return { error: "Someone can't report to themselves." };
  const supabase = await createClient();
  const { error } = await supabase.from("staff_profiles").update({ reports_to: managerId || null }).eq("id", uuid.parse(staffId));
  return error ? { error: "Couldn't save." } : done();
}

/** Usual shift and lunch batch (clinic form: "Usual shift", "Lunch batch"). Empty times clear the shift. */
export async function setStaffSchedule(staffId: string, input: { start: string; end: string; lunchBatch: string }): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "hr", "edit") && !can(ctx, "staff", "edit")) return { error: "Only HR or the Center Head sets shifts." };
  const t = /^([01]\d|2[0-3]):[0-5]\d$/;
  const start = input.start.trim();
  const end = input.end.trim();
  if ((start || end) && !(t.test(start) && t.test(end))) return { error: "Enter both shift times (e.g. 11:00 and 19:00)." };
  if (start && end <= start) return { error: "The shift must end after it starts." };
  const batch = input.lunchBatch === "1" ? 1 : input.lunchBatch === "2" ? 2 : null;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("staff_profiles")
    .update({ shift_start: start || null, shift_end: end || null, lunch_batch: batch })
    .eq("id", uuid.parse(staffId))
    .select("id");
  if (error || !data?.length) return { error: "Couldn't save. You can only change staff of your own branch." };
  return done();
}

export async function startStaffChecklist(staffId: string, kind: "joining" | "exit"): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("start_staff_checklist", { p_staff: uuid.parse(staffId), p_kind: kind });
  return error ? { error: sopError(error, "Couldn't start the checklist.") } : done();
}

export async function tickStaffChecklist(id: string, index: number, value: boolean): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("tick_staff_checklist", { p_checklist: uuid.parse(id), p_index: index, p_done: value });
  return error ? { error: sopError(error, "Couldn't update.") } : done();
}

export async function addConductNote(staffId: string, kind: string, note: string): Promise<Result> {
  const ctx = await requireStaff();
  if (note.trim().length < 3) return { error: "Write the note." };
  const supabase = await createClient();
  const { error } = await supabase.from("staff_conduct_notes").insert({ business_id: ctx.staff.businessId, staff_id: uuid.parse(staffId), kind, note: note.trim().slice(0, 500), recorded_by: ctx.staff.id });
  return error ? { error: "Only the Center Head / HR records conduct notes." } : done();
}

export async function acknowledgeSop(documentId: string, branchId: string, signature: number[][]): Promise<Result> {
  await requireStaff();
  if (!signature.length) return { error: "Sign in the box." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("acknowledge_sop", { p_document: uuid.parse(documentId), p_branch: uuid.parse(branchId), p_signature: signature.map((s) => s.map((n) => Math.round(n * 10000) / 10000)) });
  if (error) return { error: sopError(error, "Couldn't save the acknowledgement.") };
  revalidatePath("/", "layout");
  return {};
}
