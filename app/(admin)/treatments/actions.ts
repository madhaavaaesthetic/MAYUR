"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { OtpServiceError, validateOtp } from "@/lib/integrations/twofactor";
import { createClient } from "@/lib/supabase/server";
import { once } from "@/lib/once";
import { TREATMENT_SAFETY_STEPS, sopError } from "@/config/sop";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const input = z
  .object({
    branchId: uuid,
    patientId: uuid,
    appointmentId: uuid.nullable(),
    sessionId: uuid.nullable(),
    taskId: uuid.nullable(),
    serviceId: uuid.nullable(),
    procedureName: z.string().trim().min(2, "Name the procedure performed.").max(160),
    equipmentId: uuid.nullable(),
    parameters: z.array(z.object({ label: z.string().trim().min(1).max(60), value: z.string().trim().min(1).max(120) })).max(30),
    products: z.array(z.object({ productId: uuid, qty: z.number().positive().max(10000), batchId: uuid.nullable() })).max(40),
    noProducts: z.boolean(),
    bodyPartIds: z.array(uuid).max(60),
    safety: z.record(z.string(), z.boolean()),
    instrumentPack: z.string().trim().max(60),
    observations: z.string().trim().min(3, "Record the patient's response and your observations.").max(2000),
    aftercare: z.string().trim().min(3, "Record the aftercare instructions given.").max(2000),
    followUpDate: date.nullable(),
    noFollowUpReason: z.string().trim().max(200),
    otp: z.string().max(10).nullable(),
    saveRecipe: z.boolean().optional(),
  })
  .refine((v) => v.noProducts || v.products.length > 0, { message: "Add the products and consumables used, or tick \"No products used\".", path: ["products"] })
  .refine((v) => v.followUpDate || v.noFollowUpReason, { message: "Set the follow-up date, or say why no follow-up is needed.", path: ["followUpDate"] });
export type TreatmentInput = z.infer<typeof input>;

/** Saves a treatment record (SOP 4.4) through record_treatment, which also moves stock, completes the session / task and books the follow-up task. */
/** Saves the treatment record once (it also takes stock), even if the request arrives twice. */
export async function recordTreatment(raw: TreatmentInput & { submitKey?: string }): Promise<{ error?: string; id?: string }> {
  const { submitKey, ...input } = raw;
  return once("treatment.record", submitKey, input, () => saveTreatment(input as TreatmentInput));
}

async function saveTreatment(raw: TreatmentInput): Promise<{ error?: string; id?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "clinical", "treat")) return { error: "Only doctors, therapists and technicians record treatments." };
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the treatment record." };
  const v = parsed.data;
  const missing = TREATMENT_SAFETY_STEPS.find((s) => v.safety[s.key] !== true);
  if (missing) return { error: `Confirm the SOP step: ${missing.label}.` };
  const supabase = await createClient();

  // Optional patient sign-off on a package session: the code must match the one MAYUR sent.
  let signedOff = false;
  if (v.sessionId && v.otp?.trim()) {
    const { data: s } = await supabase.from("package_instance_sessions").select("signoff").eq("id", v.sessionId).maybeSingle();
    const verificationId = (s?.signoff as { verification_id?: string } | null)?.verification_id;
    if (!verificationId) return { error: "Send the sign-off code to the patient first." };
    try {
      const result = await validateOtp(verificationId, v.otp.replace(/\D/g, ""));
      if (result === "wrong_code") return { error: "That sign-off code isn't right." };
      if (result !== "verified") return { error: "The sign-off code has expired. Send a new one." };
      signedOff = true;
    } catch (e) {
      return { error: e instanceof OtpServiceError ? e.message : "Couldn't check the code." };
    }
  }

  const { data, error } = await supabase.rpc("record_treatment", {
    p: {
      branch_id: v.branchId,
      patient_id: v.patientId,
      appointment_id: v.appointmentId,
      package_session_id: v.sessionId,
      care_task_id: v.taskId,
      service_id: v.serviceId,
      procedure_name: v.procedureName,
      equipment_id: v.equipmentId,
      parameters: v.parameters,
      products: v.products.map((p) => ({ product_id: p.productId, qty: p.qty, batch_id: p.batchId })),
      no_products: v.noProducts,
      body_part_ids: v.bodyPartIds,
      safety: Object.fromEntries(TREATMENT_SAFETY_STEPS.map((s) => [s.key, true])),
      instrument_pack: v.instrumentPack,
      observations: v.observations,
      aftercare: v.aftercare,
      follow_up_date: v.followUpDate,
      no_follow_up_reason: v.noFollowUpReason || null,
      signed_off: signedOff,
    },
  });
  if (error || !data) return { error: sopError(error, "Couldn't save the treatment record.") };
  // "Save as standard": the products used become the default consumables for this service.
  if (v.saveRecipe && v.serviceId && !v.noProducts && v.products.length) {
    await supabase.rpc("save_consumption_recipe", { p_service: v.serviceId, p_items: v.products.map((p) => ({ product_id: p.productId, qty: p.qty })) });
  }
  // The procedure is done once it's recorded: close the visit so it can't turn into a no-show later.
  // Status moves one step at a time (scheduled/confirmed → checked in → completed).
  if (v.appointmentId) {
    const visit = () => supabase.from("appointments").update({ status: "checked_in" }).eq("id", v.appointmentId!).eq("type", "procedure");
    await visit().in("status", ["scheduled", "confirmed"]);
    await supabase.from("appointments").update({ status: "completed" }).eq("id", v.appointmentId).eq("type", "procedure").in("status", ["checked_in", "engaged"]);
    revalidatePath("/appointments");
  }
  revalidatePath(`/patients/${v.patientId}`);
  if (v.appointmentId) revalidatePath(`/appointments/${v.appointmentId}`);
  if (v.taskId) revalidatePath(`/tasks/${v.taskId}`);
  return { id: data };
}
