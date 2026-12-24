"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { cleanConsultationData, rxItem, type FieldSpec } from "@/lib/clinical";
import { createClient } from "@/lib/supabase/server";
import { once } from "@/lib/once";
import { consultOutcomeOf, consultStepsFor, sopError } from "@/config/sop";

const uuid = z.string().uuid();

const input = z.object({
  appointmentId: uuid,
  templateId: uuid.nullable(),
  chiefComplaint: z.string().trim().max(500),
  data: z.record(z.string(), z.unknown()),
  diagnosis: z.array(z.string().trim().min(1).max(120)).max(20),
  advice: z.string().trim().max(2000),
  followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  rx: z.array(rxItem).max(40),
  rxNotes: z.string().trim().max(1000),
  rxPatientVisible: z.boolean(),
  // Doctor SOP 4.1 confirmations + the next step when no follow-up date is set.
  sop: z.record(z.string(), z.union([z.boolean(), z.string().max(300)])),
});
export type ConsultationInput = z.infer<typeof input>;

/**
 * Saves the consultation for an appointment (one per appointment) and its prescription.
 * Returns the prescription id so the caller can open the printable Rx.
 */
export async function saveConsultation(raw: ConsultationInput): Promise<{ error?: string; prescriptionId?: string | null }> {
  // No form key: edits are saved again on purpose; only an identical copy sent while saving is held back.
  return once("consultation.save", null, raw, () => writeConsultation(raw));
}

async function writeConsultation(raw: ConsultationInput): Promise<{ error?: string; prescriptionId?: string | null }> {
  const ctx = await requireStaff();
  if (!can(ctx, "clinical", "create")) return { error: "Only doctors can write consultations." };
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the consultation." };
  const v = parsed.data;
  // Consultation only (advice / medicines): the treatment steps and a next step don't apply.
  const outcome = consultOutcomeOf(v.sop);
  const steps = consultStepsFor(outcome);
  const missing = steps.find((s) => v.sop[s.key] !== true);
  if (missing) return { error: `Consultation SOP: confirm "${missing.label}".` };
  if (!v.chiefComplaint) return { error: "Record the patient's concern (chief complaint)." };
  const nextStep = String(v.sop.next_step ?? "").trim() || (outcome === "consult_only" ? "Consultation only — no procedure" : "");
  if (outcome === "treatment" && !v.followUpDate && !nextStep) return { error: "Schedule the treatment or a follow-up date (Doctor SOP step 9)." };
  const supabase = await createClient();

  const { data: appt } = await supabase.from("appointments").select("id, branch_id, business_id, patient_id, staff_id").eq("id", v.appointmentId).maybeSingle();
  if (!appt?.patient_id) return { error: "This appointment has no registered patient." };

  let schema: FieldSpec[] = [];
  if (v.templateId) {
    const { data: t } = await supabase.from("consultation_templates").select("schema").eq("id", v.templateId).maybeSingle();
    schema = (t?.schema ?? []) as FieldSpec[];
  }
  // Doctor = the appointment's doctor, else whoever writes it.
  const doctorId = appt.staff_id ?? ctx.staff.id;
  const row = {
    business_id: appt.business_id,
    branch_id: appt.branch_id,
    patient_id: appt.patient_id,
    appointment_id: appt.id,
    doctor_id: doctorId,
    template_id: v.templateId,
    chief_complaint: v.chiefComplaint || null,
    data: cleanConsultationData(schema, v.data),
    diagnosis: v.diagnosis,
    advice: v.advice || null,
    follow_up_date: v.followUpDate,
    sop: { ...Object.fromEntries(steps.map((s) => [s.key, true])), outcome, next_step: nextStep },
  };

  // A medicine line with details but no medicine name would be dropped silently: stop and say so.
  const halfRow = v.rx.findIndex((i) => !i.drug.trim() && Object.entries(i).some(([k, x]) => k !== "drug" && typeof x === "string" && x.trim()));
  if (halfRow >= 0) return { error: `Prescription line ${halfRow + 1} has no medicine name. Enter the medicine or remove the line.` };

  const { data: existing } = await supabase.from("consultations").select("id").eq("appointment_id", appt.id).maybeSingle();
  const saved = existing
    ? await supabase.from("consultations").update(row).eq("id", existing.id).select("id").single()
    : await supabase.from("consultations").insert({ ...row, created_by: ctx.staff.id }).select("id").single();
  if (saved.error || !saved.data) return { error: sopError(saved.error, "Couldn't save the consultation.") };
  const consultationId = saved.data.id;

  let prescriptionId: string | null = null;
  const items = v.rx.filter((i) => i.drug.trim());
  if (items.length) {
    const { data: rx } = await supabase.from("prescriptions").select("id").eq("consultation_id", consultationId).order("created_at").limit(1).maybeSingle();
    const rxRow = {
      business_id: appt.business_id,
      branch_id: appt.branch_id,
      patient_id: appt.patient_id,
      consultation_id: consultationId,
      appointment_id: appt.id,
      doctor_id: doctorId,
      items,
      notes: v.rxNotes || null,
      patient_visible: v.rxPatientVisible,
    };
    const res = rx
      ? await supabase.from("prescriptions").update(rxRow).eq("id", rx.id).select("id").single()
      : await supabase.from("prescriptions").insert({ ...rxRow, created_by: ctx.staff.id }).select("id").single();
    if (res.error || !res.data) return { error: "The consultation was saved but the prescription couldn't be." };
    prescriptionId = res.data.id;
  }
  revalidatePath(`/appointments/${appt.id}`);
  revalidatePath(`/appointments/${appt.id}/consult`);
  revalidatePath(`/patients/${appt.patient_id}`);
  return { prescriptionId };
}

export async function saveRxTemplate(name: string, items: unknown, shared: boolean): Promise<{ error?: string; id?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "clinical", "create")) return { error: "Only doctors can save prescription templates." };
  const parsed = z.array(rxItem).min(1).max(40).safeParse(items);
  if (!parsed.success) return { error: "Add at least one medicine first." };
  if (!name.trim()) return { error: "Name the template." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("rx_templates")
    .insert({ business_id: ctx.staff.businessId, doctor_id: shared && ctx.isSuperAdmin ? null : ctx.staff.id, name: name.trim().slice(0, 80), items: parsed.data })
    .select("id")
    .single();
  if (error || !data) return { error: "Couldn't save the template." };
  return { id: data.id };
}
