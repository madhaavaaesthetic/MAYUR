"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { maskPhone } from "@/lib/auth/portal";
import { MessageCentralError, sendOtp, validateOtp } from "@/lib/integrations/messagecentral";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/db/types";

const uuid = z.string().uuid();

function friendly(error: { message: string; code?: string } | null, fallback: string) {
  if (!error) return fallback;
  if (/violates check constraint|unique constraint/.test(error.message)) return fallback;
  if (["23514", "42501", "P0001"].includes(error.code ?? "")) return error.message;
  return fallback;
}

// ───────── Settings → Consent forms ─────────

const docInput = z.object({
  id: uuid.nullable(),
  kind: z.enum(["photo", "treatment", "procedure", "general"]),
  lang: z.enum(["en", "hi", "or", "mr"]),
  serviceId: uuid.nullable(),
  title: z.string().trim().min(2, "Give the form a title.").max(120),
  body: z.string().trim().min(20, "The consent text is too short.").max(20000),
});

/** Creates or updates a DRAFT (published text is frozen; edit by starting a new version). */
export async function saveConsentDraft(raw: z.infer<typeof docInput>): Promise<{ error?: string; id?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "settings", "edit")) return { error: "You don't have permission to change consent forms." };
  const parsed = docInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const v = parsed.data;
  if (v.kind === "procedure" && !v.serviceId) return { error: "Choose the procedure this form is for." };
  const row = { kind: v.kind, lang: v.lang, service_id: v.kind === "procedure" ? v.serviceId : null, title: v.title, body: v.body };
  const supabase = await createClient();
  if (v.id) {
    const { data, error } = await supabase.from("consent_documents").update(row).eq("id", v.id).eq("status", "draft").select("id");
    if (error || !data?.length) return { error: "Only drafts can be edited. Start a new version instead." };
    revalidatePath("/settings/consents");
    return { id: v.id };
  }
  const { data, error } = await supabase
    .from("consent_documents")
    .insert({ ...row, business_id: ctx.staff.businessId, created_by: ctx.staff.id })
    .select("id")
    .single();
  if (error || !data) return { error: "Couldn't save the draft." };
  revalidatePath("/settings/consents");
  return { id: data.id };
}

/** Copies a published/archived form into a new draft for the next version. */
export async function newConsentVersion(documentId: string): Promise<{ error?: string; id?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "settings", "edit")) return { error: "You don't have permission to change consent forms." };
  const supabase = await createClient();
  const { data: src } = await supabase.from("consent_documents").select("kind, lang, service_id, title, body").eq("id", uuid.parse(documentId)).maybeSingle();
  if (!src) return { error: "Form not found." };
  const { data, error } = await supabase
    .from("consent_documents")
    .insert({ ...src, business_id: ctx.staff.businessId, created_by: ctx.staff.id })
    .select("id")
    .single();
  if (error || !data) return { error: "Couldn't start a new version." };
  revalidatePath("/settings/consents");
  return { id: data.id };
}

export async function publishConsent(documentId: string): Promise<{ error?: string }> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("publish_consent_document", { p_document: uuid.parse(documentId) });
  if (error) return { error: friendly(error, "Couldn't publish the form.") };
  revalidatePath("/settings/consents");
  return {};
}

export async function archiveConsent(documentId: string): Promise<{ error?: string }> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("archive_consent_document", { p_document: uuid.parse(documentId) });
  if (error) return { error: friendly(error, "Couldn't withdraw the form.") };
  revalidatePath("/settings/consents");
  return {};
}

// ───────── Capture on the patient profile ─────────

const strokes = z.array(z.array(z.number().min(0).max(1)).min(2).max(3000)).min(1, "Ask the patient to sign in the box.").max(60);
const captureInput = z.object({
  patientId: uuid,
  branchId: uuid,
  documentId: uuid,
  appointmentId: uuid.nullable(),
  signerName: z.string().trim().min(2, "Enter who is signing.").max(120),
  signerRelation: z.enum(["self", "parent", "guardian", "spouse", "other"]),
  method: z.enum(["signature", "otp", "witnessed"]),
  strokes: strokes.nullable(),
  otpRequestId: uuid.nullable(),
  otp: z.string().max(10).nullable(),
});

function canCapture(ctx: Awaited<ReturnType<typeof requireStaff>>) {
  return can(ctx, "patients", "edit") || can(ctx, "clinical", "consent");
}

/** Sends the patient an SMS code that confirms they accept this consent form. */
export async function sendConsentOtp(patientId: string, documentId: string): Promise<{ error?: string; requestId?: string; masked?: string }> {
  const ctx = await requireStaff();
  if (!canCapture(ctx)) return { error: "You can't record consent." };
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("id, phone").eq("id", uuid.parse(patientId)).maybeSingle();
  if (!p?.phone) return { error: "This patient has no mobile number on file. Use the signature instead." };
  try {
    const { verificationId } = await sendOtp(p.phone, "SMS");
    const masked = maskPhone(p.phone);
    const { data, error } = await supabase
      .from("consent_otp_requests")
      .insert({ business_id: ctx.staff.businessId, patient_id: p.id, consent_document_id: uuid.parse(documentId), verification_id: verificationId, phone_masked: masked, requested_by: ctx.staff.id })
      .select("id")
      .single();
    if (error || !data) return { error: "Couldn't start the confirmation." };
    return { requestId: data.id, masked };
  } catch (e) {
    return { error: e instanceof MessageCentralError ? e.message : "Couldn't send the code." };
  }
}

/** Records the patient's acceptance of the CURRENT published version (signature, SMS code or witnessed paper form). */
export async function captureConsent(raw: z.infer<typeof captureInput>): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!canCapture(ctx)) return { error: "You can't record consent." };
  const parsed = captureInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the consent details." };
  const v = parsed.data;
  const supabase = await createClient();

  let evidence: Json = {};
  if (v.method === "signature") {
    if (!v.strokes) return { error: "Ask the patient to sign in the box." };
    evidence = { strokes: v.strokes.map((s) => s.map((n) => Math.round(n * 10000) / 10000)) };
  } else if (v.method === "otp") {
    if (!v.otpRequestId || !v.otp) return { error: "Send the code and enter what the patient received." };
    const { data: req } = await supabase.from("consent_otp_requests").select("id, verification_id, phone_masked, patient_id, consent_document_id").eq("id", v.otpRequestId).maybeSingle();
    if (!req || req.patient_id !== v.patientId || req.consent_document_id !== v.documentId) return { error: "Send a new code." };
    try {
      const result = await validateOtp(req.verification_id, v.otp.replace(/\D/g, ""));
      if (result === "wrong_code") return { error: "That code isn't right." };
      if (result !== "verified") return { error: "The code has expired. Send a new one." };
    } catch (e) {
      return { error: e instanceof MessageCentralError ? e.message : "Couldn't check the code." };
    }
    evidence = { phone_masked: req.phone_masked, otp_request_id: req.id, verified_at: new Date().toISOString() };
  } else {
    evidence = { witnessed_by: ctx.staff.id };
  }

  const { error } = await supabase.from("consent_acceptances").insert({
    business_id: ctx.staff.businessId,
    branch_id: v.branchId,
    patient_id: v.patientId,
    consent_document_id: v.documentId,
    method: v.method,
    evidence,
    signer_name: v.signerName,
    signer_relation: v.signerRelation,
    appointment_id: v.appointmentId,
    captured_by: ctx.staff.id,
  });
  if (error) return { error: "Couldn't record the consent. Treatment, procedure and photo consents are taken by a doctor, therapist or technician; or the form was replaced by a newer version (reload and try again)." };
  revalidatePath(`/patients/${v.patientId}`);
  return {};
}

// ───────── Photo export log ─────────

const exportInput = z.object({
  photoId: uuid,
  watermarked: z.boolean(),
  anonymized: z.boolean(),
  purpose: z.enum(["patient", "consultation", "marketing", "conference", "other"]),
});

/** Logs an export before the browser saves the file; refusing here blocks the download. */
export async function logPhotoExport(raw: z.infer<typeof exportInput>): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "photos", "export")) return { error: "You can't export photos." };
  const parsed = exportInput.safeParse(raw);
  if (!parsed.success) return { error: "Check the export options." };
  const v = parsed.data;
  if ((v.purpose === "marketing" || v.purpose === "conference") && !v.anonymized) return { error: "Hide the patient's identity (eye bar or blur) for marketing or conference use." };
  const supabase = await createClient();
  const { error } = await supabase.from("photo_exports").insert({ business_id: ctx.staff.businessId, photo_id: v.photoId, watermarked: v.watermarked, anonymized: v.anonymized, purpose: v.purpose, exported_by: ctx.staff.id });
  if (error) return { error: "Couldn't log the export." };
  return {};
}
