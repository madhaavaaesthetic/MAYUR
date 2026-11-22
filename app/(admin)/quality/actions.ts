"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { sopError } from "@/config/sop";

const uuid = z.string().uuid();
type Result = { error?: string; id?: string };
const ok = (id?: string): Result => (revalidatePath("/quality"), { id });

export async function reportIncident(input: {
  branchId: string;
  kind: string;
  severity: string;
  occurredAt: string;
  patientId: string | null;
  equipmentId: string | null;
  description: string;
  immediateAction: string;
  doctorInformed: boolean;
}): Promise<Result> {
  await requireStaff();
  if (input.description.trim().length < 10) return { error: "Describe what happened (at least a sentence)." };
  if (input.immediateAction.trim().length < 3) return { error: "Record the immediate action taken." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_incident", {
    p: {
      branch_id: uuid.parse(input.branchId),
      kind: input.kind,
      severity: input.severity,
      occurred_at: input.occurredAt ? new Date(input.occurredAt).toISOString() : null,
      patient_id: input.patientId,
      equipment_id: input.equipmentId,
      description: input.description.trim().slice(0, 2000),
      immediate_action: input.immediateAction.trim().slice(0, 1000),
      doctor_informed: input.doctorInformed,
    },
  });
  return error ? { error: sopError(error, "Couldn't save the incident report.") } : ok(data ?? undefined);
}

export async function updateIncident(id: string, step: "review" | "close", text: string, text2: string): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_incident", { p_incident: uuid.parse(id), p_step: step, p_text: text.slice(0, 2000), p_text2: text2.slice(0, 2000) });
  return error ? { error: sopError(error, "Couldn't update the incident.") } : ok();
}

export async function registerComplaint(input: {
  branchId: string;
  patientId: string | null;
  name: string;
  phone: string;
  channel: string;
  category: string;
  isClinical: boolean;
  description: string;
}): Promise<Result> {
  await requireStaff();
  if (!input.name.trim()) return { error: "Who is complaining?" };
  if (input.description.trim().length < 10) return { error: "Describe the complaint." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("register_complaint", {
    p: {
      branch_id: uuid.parse(input.branchId),
      patient_id: input.patientId,
      complainant_name: input.name.trim().slice(0, 120),
      complainant_phone: input.phone.trim().slice(0, 20),
      channel: input.channel,
      category: input.category,
      is_clinical: input.isClinical,
      description: input.description.trim().slice(0, 2000),
    },
  });
  return error ? { error: sopError(error, "Couldn't register the complaint.") } : ok(data ?? undefined);
}

export async function advanceComplaint(id: string, step: string, text: string): Promise<Result> {
  await requireStaff();
  const s = z.enum(["clinical_review", "investigation", "resolution", "communication", "close"]).safeParse(step);
  if (!s.success) return { error: "Unknown step." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("advance_complaint", { p_complaint: uuid.parse(id), p_step: s.data, p_text: text.slice(0, 2000) });
  return error ? { error: sopError(error, "Couldn't update the complaint.") } : ok();
}

export async function recordFeedback(input: {
  branchId: string;
  patientId: string;
  appointmentId: string | null;
  rating: number;
  staffRating: number | null;
  hygieneRating: number | null;
  waitRating: number | null;
  wouldRecommend: boolean | null;
  comments: string;
}): Promise<Result> {
  const ctx = await requireStaff();
  if (!(input.rating >= 1 && input.rating <= 5)) return { error: "Choose an overall rating." };
  const supabase = await createClient();
  const { data: row, error } = await supabase.from("patient_feedback").insert({
    business_id: ctx.staff.businessId,
    branch_id: uuid.parse(input.branchId),
    patient_id: uuid.parse(input.patientId),
    appointment_id: input.appointmentId,
    rating: input.rating,
    staff_rating: input.staffRating,
    hygiene_rating: input.hygieneRating,
    wait_rating: input.waitRating,
    would_recommend: input.wouldRecommend,
    comments: input.comments.trim().slice(0, 1000) || null,
    collected_by: ctx.staff.id,
  }).select("id").single();
  if (error || !row) return { error: error?.code === "23505" ? "Feedback for this visit is already recorded." : "Couldn't save the feedback." };
  if (input.appointmentId) revalidatePath(`/appointments/${input.appointmentId}`);
  return ok(row.id);
}

/** PRD §6.13: staff asked a happy patient for a Google review. */
export async function markReviewRequested(feedbackId: string): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_review_requested", { p_feedback: uuid.parse(feedbackId) });
  return error ? { error: sopError(error, "Couldn't save.") } : ok();
}

export async function saveReviewSettings(branchId: string, url: string, minRating: number): Promise<Result> {
  const ctx = await requireStaff();
  const u = url.trim();
  if (u && !/^https:\/\/[^\s]+$/.test(u)) return { error: "Paste the full review link starting with https://" };
  if (!(minRating >= 3 && minRating <= 5)) return { error: "Choose 3, 4 or 5 stars." };
  const supabase = await createClient();
  const rows = [
    { business_id: ctx.staff.businessId, branch_id: uuid.parse(branchId), key: "feedback.google_review_url", value: u || null },
    { business_id: ctx.staff.businessId, branch_id: uuid.parse(branchId), key: "feedback.review_min_rating", value: minRating },
  ];
  const { error } = await supabase.from("settings").upsert(rows, { onConflict: "business_id,branch_id,key" });
  return error ? { error: "Only managers with settings access can change this." } : ok();
}

export async function startAudit(branchId: string, templateId: string): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_audit", { p_branch: uuid.parse(branchId), p_template: uuid.parse(templateId) });
  return error || !data ? { error: sopError(error, "Couldn't start the audit.") } : ok(data);
}

export async function completeAudit(auditId: string, results: { area: string; question: string; result: string | null; note: string | null }[]): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("complete_audit", { p_audit: uuid.parse(auditId), p_results: results });
  if (error) return { error: sopError(error, "Couldn't complete the audit.") };
  revalidatePath(`/quality/audits/${auditId}`);
  return ok();
}

export async function updateObservation(id: string, step: string, input: { responsibleId?: string; action?: string; target?: string; note?: string }): Promise<Result> {
  await requireStaff();
  const s = z.enum(["assign", "done", "verify", "close"]).safeParse(step);
  if (!s.success) return { error: "Unknown step." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_observation", {
    p_observation: uuid.parse(id),
    p_step: s.data,
    p_responsible: (input.responsibleId || null) as string,
    p_action: (input.action ?? "").slice(0, 1000),
    p_target: (input.target && /^\d{4}-\d{2}-\d{2}$/.test(input.target) ? input.target : null) as string,
    p_note: (input.note ?? "").slice(0, 1000),
  });
  return error ? { error: sopError(error, "Couldn't update the observation.") } : ok();
}
