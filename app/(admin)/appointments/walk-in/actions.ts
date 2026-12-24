"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { maskPhone } from "@/lib/auth/portal";
import { can, requireStaff } from "@/lib/auth/staff";
import { staffAtBranch } from "@/lib/branch-staff";
import { OtpServiceError, OTP_LENGTH, sendOtp, validateOtp } from "@/lib/integrations/twofactor";
import { appUrl } from "@/lib/site";
import { handOffProcedure } from "@/lib/procedure-handoff";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { once } from "@/lib/once";
import { zonedParts, zonedToday, zonedToUtcIso } from "@/lib/time";
import { normalizeIndianPhone, uuidv7 } from "@/lib/utils";

const uuid = z.string().uuid();
const CODE_TTL_MS = 10 * 60_000; // a code is good for 10 minutes
const VERIFIED_TTL_MS = 30 * 60_000; // a verified number must be registered within 30 minutes
const MAX_ATTEMPTS = 5;
const LIMITS = { phonePer15m: 3, staffPerHour: 30, cooldownMs: 45_000 };
const SETUP_MISSING = "Walk-in verification isn't set up yet: the database update (migration 075) still has to be run.";

export type WalkInPatient = { id: string; code: string; name: string; gender: string | null; historyOnFile: boolean };

/** Branch access plus the two permissions a walk-in needs. */
async function deskContext(branchId: string) {
  const ctx = await requireStaff();
  if (!ctx.branches.some((b) => b.id === branchId)) return { error: "You don't work at that clinic." } as const;
  if (!can(ctx, "patients", "create") || !can(ctx, "appointments", "create")) return { error: "You don't have permission to register walk-ins." } as const;
  return { ctx } as const;
}

/** The patient with this number, if this staff member may see them; or why they can't use it. */
async function lookup(phone: string): Promise<{ patient: WalkInPatient | null; error?: string }> {
  const supabase = await createClient();
  const { data } = await supabase.from("patients").select("id, code, full_name, gender, is_active, medical_history_declared_at").eq("phone", phone).maybeSingle();
  if (data) {
    if (!data.is_active) return { patient: null, error: "This mobile number belongs to an inactive patient record. Ask a super admin to reactivate it." };
    return { patient: { id: data.id, code: data.code, name: data.full_name, gender: data.gender, historyOnFile: !!data.medical_history_declared_at } };
  }
  const { data: other } = await supabase.rpc("patient_phone_conflicts", { p_phones: [phone] });
  if (other?.length) return { patient: null, error: `This mobile number is already registered at ${other[0]?.branch_name ?? "another clinic"}. Ask a super admin to share the patient with your clinic.` };
  return { patient: null };
}

/** Step 1: look the number up and text the patient a code. */
export async function sendWalkInOtp(branchId: string, rawPhone: string): Promise<{ error?: string; requestId?: string; masked?: string; patient?: WalkInPatient | null }> {
  const d = await deskContext(branchId);
  if ("error" in d) return { error: d.error };
  const { ctx } = d;
  const phone = normalizeIndianPhone(rawPhone);
  if (!phone) return { error: "Enter a valid 10-digit mobile number." };
  const found = await lookup(phone);
  if (found.error) return { error: found.error };

  const admin = createAdminClient();
  const since = (ms: number) => new Date(Date.now() - ms).toISOString();
  const [{ data: last, error: readError }, { count: phoneCount }, { count: staffCount }] = await Promise.all([
    admin.from("desk_otp_requests").select("created_at").eq("phone", phone).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("desk_otp_requests").select("id", { count: "exact", head: true }).eq("phone", phone).gte("created_at", since(15 * 60_000)),
    admin.from("desk_otp_requests").select("id", { count: "exact", head: true }).eq("requested_by", ctx.staff.id).gte("created_at", since(60 * 60_000)),
  ]);
  if (readError) return { error: readError.code === "42P01" ? SETUP_MISSING : "Couldn't start the verification." };
  if (last && Date.now() - new Date(last.created_at).getTime() < LIMITS.cooldownMs) return { error: "A code was just sent. Wait a moment before sending another." };
  if ((phoneCount ?? 0) >= LIMITS.phonePer15m) return { error: "Too many codes for this number. Wait 15 minutes, or register without verifying." };
  if ((staffCount ?? 0) >= LIMITS.staffPerHour) return { error: "Too many codes sent from your account in the last hour. Try again later." };

  let verificationId: string;
  try {
    verificationId = (await sendOtp(phone, "SMS")).verificationId;
  } catch (e) {
    return { error: e instanceof OtpServiceError ? e.message : "Couldn't send the code. Register without verifying, or try again." };
  }
  const id = uuidv7();
  const { error } = await admin.from("desk_otp_requests").insert({ id, business_id: ctx.staff.businessId, branch_id: branchId, phone, verification_id: verificationId, requested_by: ctx.staff.id });
  if (error) return { error: "Couldn't start the verification." };
  return { requestId: id, masked: maskPhone(phone), patient: found.patient };
}

/** Step 1b: the patient reads the code out; check it. */
export async function verifyWalkInOtp(requestId: string, code: string): Promise<{ error?: string; verified?: true; expired?: true }> {
  const ctx = await requireStaff();
  if (!uuid.safeParse(requestId).success) return { error: "Send the code again.", expired: true };
  if (!new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code.trim())) return { error: `Enter the ${OTP_LENGTH}-digit code.` };
  const admin = createAdminClient();
  const { data: req } = await admin.from("desk_otp_requests").select("id, verification_id, status, attempts, created_at, requested_by").eq("id", requestId).maybeSingle();
  if (!req || req.requested_by !== ctx.staff.id || req.status !== "sent" || Date.now() - new Date(req.created_at).getTime() > CODE_TTL_MS) {
    return { error: "That code has expired. Send a new one.", expired: true };
  }
  if (req.attempts >= MAX_ATTEMPTS) {
    await admin.from("desk_otp_requests").update({ status: "failed" }).eq("id", req.id);
    return { error: "Too many wrong codes. Send a new one.", expired: true };
  }
  await admin.from("desk_otp_requests").update({ attempts: req.attempts + 1 }).eq("id", req.id);
  let result;
  try {
    result = await validateOtp(req.verification_id, code.trim());
  } catch (e) {
    return { error: e instanceof OtpServiceError ? e.message : "Couldn't check the code. Try again." };
  }
  if (result === "wrong_code") return { error: "That code isn't right. Ask the patient to read it again." };
  if (result !== "verified") {
    await admin.from("desk_otp_requests").update({ status: "failed" }).eq("id", req.id);
    return { error: result === "too_many" ? "Too many wrong codes. Send a new one." : "That code has expired. Send a new one.", expired: true };
  }
  await admin.from("desk_otp_requests").update({ status: "verified", verified_at: new Date().toISOString() }).eq("id", req.id);
  return { verified: true };
}

const text = (max: number) => z.string().trim().max(max);
const walkInInput = z
  .object({
    branchId: uuid,
    phone: z.string().max(20),
    otpRequestId: uuid.nullable(),
    skipReason: text(200).nullable(),
    name: text(120),
    gender: z.enum(["female", "male", "other", "undisclosed"]).nullable(),
    dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    conditions: text(1000).nullable(),
    allergies: text(1000).nullable(),
    medications: text(1000).nullable(),
    pregnancy: z.enum(["no", "pregnant", "breastfeeding"]).nullable(),
    doctorId: uuid.nullable(),
    serviceId: uuid.nullable(),
    complaint: text(500),
    /** "procedure": the patient came only for a procedure (no consultation); doctorId is then the person doing it. */
    visit: z.enum(["consultation", "procedure"]).optional(),
  })
  .refine((v) => v.otpRequestId || (v.skipReason && v.skipReason.length >= 3), { message: "Verify the mobile with the code, or say why it can't be verified now." });
export type WalkInInput = z.infer<typeof walkInInput>;

/**
 * Step 2: register (or reuse) the patient, book a visit starting now with the doctor, check them in and tell
 * the doctor. Medical history is asked here because check-in needs it (Receptionist SOP 3.4).
 */
type WalkInResult = { error?: string; appointmentId?: string; patient?: { id: string; code: string; name: string }; joinUrl?: string; verified?: boolean };

/** Registers the walk-in once, even if the request arrives twice (see lib/once.ts). */
export async function registerWalkIn(raw: WalkInInput & { submitKey?: string }): Promise<WalkInResult> {
  const { submitKey, ...input } = raw;
  return once("walkin.register", submitKey, input, () => saveWalkIn(input));
}

async function saveWalkIn(raw: WalkInInput): Promise<WalkInResult> {
  const parsed = walkInInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the details." };
  const v = parsed.data;
  const d = await deskContext(v.branchId);
  if ("error" in d) return { error: d.error };
  const { ctx } = d;

  // Procedure-only walk-in: check the person and the procedure before registering anyone.
  const procedure = v.visit === "procedure";
  const people = await staffAtBranch(v.branchId);
  if (procedure) {
    const who = people.find((p) => p.id === v.doctorId);
    if (!who || !["technician", "therapist", "doctor"].includes(who.role_key)) return { error: "Choose who will do the procedure." };
    if (!v.serviceId) return { error: "Choose the procedure." };
    const { data: pickedSvc } = await (await createClient()).from("services").select("code, is_active").eq("id", v.serviceId).maybeSingle();
    if (!pickedSvc?.is_active || pickedSvc.code === "CONSULT") return { error: "Choose a procedure, not a consultation." };
  }
  const phone = normalizeIndianPhone(v.phone);
  if (!phone) return { error: "Enter a valid 10-digit mobile number." };
  const admin = createAdminClient();
  const supabase = await createClient();

  // The code must have been checked for this number, by this person, recently.
  let verified = false;
  if (v.otpRequestId) {
    const { data: req } = await admin.from("desk_otp_requests").select("id, phone, status, requested_by, verified_at").eq("id", v.otpRequestId).maybeSingle();
    if (!req || req.phone !== phone || req.requested_by !== ctx.staff.id || req.status !== "verified" || !req.verified_at || Date.now() - new Date(req.verified_at).getTime() > VERIFIED_TTL_MS) {
      return { error: "The mobile verification has expired. Send a new code." };
    }
    verified = true;
  }

  const found = await lookup(phone);
  if (found.error) return { error: found.error };
  let patient = found.patient;
  const history = { conditions: v.conditions || null, allergies: v.allergies || null, medications: v.medications || null, pregnancy: v.gender === "female" ? v.pregnancy : null, notes: null };
  const needsHistory = !patient?.historyOnFile;
  if (needsHistory && v.gender === "female" && !v.pregnancy) return { error: "Ask about pregnancy / breast-feeding." };
  const now = new Date().toISOString();
  const verifiedCols = verified ? { phone_verified_at: now, phone_verified_by: ctx.staff.id } : {};

  if (!patient) {
    if (v.name.length < 2) return { error: "Enter the patient's name." };
    if (!v.gender) return { error: "Choose the gender." };
    const id = uuidv7();
    const { error } = await supabase.from("patients").insert({
      id,
      business_id: ctx.staff.businessId,
      registered_branch_id: v.branchId,
      full_name: v.name,
      phone,
      gender: v.gender,
      date_of_birth: v.dateOfBirth,
      source: "Walk-in",
      medical_history: history,
      medical_history_declared_at: now,
      medical_history_declared_by: ctx.staff.id,
      ...verifiedCols,
    });
    if (error) return { error: error.code === "23505" ? "This mobile number was just registered by someone else. Search for the patient instead." : "Couldn't register the patient." };
    const { data } = await supabase.from("patients").select("id, code, full_name").eq("id", id).maybeSingle();
    if (!data) return { error: "Couldn't register the patient." };
    patient = { id: data.id, code: data.code, name: data.full_name, gender: v.gender, historyOnFile: true };
  } else if (needsHistory || verified) {
    const { error } = await supabase
      .from("patients")
      .update({
        ...(needsHistory ? { medical_history: history, medical_history_declared_at: now, medical_history_declared_by: ctx.staff.id, ...(patient.gender ? {} : v.gender ? { gender: v.gender } : {}) } : {}),
        ...verifiedCols,
      })
      .eq("id", patient.id);
    if (error) return { error: "Couldn't update the patient's details." };
  }
  if (v.otpRequestId) await admin.from("desk_otp_requests").update({ status: "used" }).eq("id", v.otpRequestId);

  // Who sees the patient: the chosen doctor (or the person doing the procedure), or every doctor at the clinic.
  const doctors = people.filter((p) => p.role_key === "doctor");
  if (v.doctorId && !people.some((p) => p.id === v.doctorId)) return { error: "That doctor doesn't work at this clinic." };

  const { data: branch } = await supabase.from("branches").select("timezone, code").eq("id", v.branchId).single();
  const tz = branch?.timezone ?? "Asia/Kolkata";
  const { data: svc } = v.serviceId
    ? await supabase.from("services").select("id, duration_minutes").eq("id", v.serviceId).maybeSingle()
    : await supabase.from("services").select("id, duration_minutes").eq("code", "CONSULT").eq("is_active", true).maybeSingle();
  const minutes = Math.min(procedure ? 480 : 120, Math.max(10, svc?.duration_minutes ?? 15));
  const nowMin = Math.floor(zonedParts(new Date(), tz).minutes / 5) * 5;
  const startsAt = zonedToUtcIso(zonedToday(tz), nowMin, tz);
  const endsAt = new Date(new Date(startsAt).getTime() + minutes * 60_000).toISOString();
  const notes = [procedure ? "Walk-in for a procedure (no consultation)." : null, v.complaint && `Walk-in: ${v.complaint}`, verified ? "Mobile verified by SMS code." : `Mobile not verified: ${v.skipReason}`].filter(Boolean).join("\n");

  const args = {
    p_branch_id: v.branchId,
    p_patient_id: patient.id,
    p_guest_name: null,
    p_guest_phone: null,
    p_type: procedure ? "procedure" : "consultation",
    p_status: "confirmed",
    p_starts_at: startsAt,
    p_ends_at: endsAt,
    p_staff_id: v.doctorId,
    p_room_id: null,
    p_notes: notes,
    p_source: "walk_in",
    p_services: svc ? [{ service_id: svc.id, duration_minutes: minutes }] : [],
  };
  const { data: appointmentId, error: bookError } = await supabase.rpc("book_appointment", args as unknown as Parameters<typeof supabase.rpc<"book_appointment">>[1]);
  if (bookError || !appointmentId) return { error: ["23514", "42501", "23505"].includes(bookError?.code ?? "") ? bookError!.message : "Registered the patient, but couldn't book the visit. Book it from the calendar." };
  const { error: inError } = await supabase.from("appointments").update({ status: "checked_in" }).eq("id", appointmentId);

  // Procedure-only: the person doing it gets the task (usual products) and the patient the consent reminder.
  let handOffNote: string | undefined;
  if (procedure && svc) {
    const res = await handOffProcedure(supabase, {
      businessId: ctx.staff.businessId,
      branchId: v.branchId,
      patientId: patient.id,
      patientName: patient.name,
      appointmentId,
      serviceIds: [svc.id],
      staffId: v.doctorId!,
      startsAt,
      instructions: v.complaint,
    });
    handOffNote = res.note;
  }

  const recipients = v.doctorId ? [v.doctorId] : doctors.map((p) => p.id);
  if (recipients.length) {
    await admin.from("staff_notifications").insert(
      recipients
        .filter((r) => r !== ctx.staff.id)
        .map((r) => ({
          business_id: ctx.staff.businessId,
          recipient_staff_id: r,
          kind: "system",
          title: `${procedure ? "Walk-in for procedure" : "Walk-in waiting"}: ${patient!.name}`,
          body: [branch?.code, v.complaint || (procedure ? "Procedure" : "Consultation")].filter(Boolean).join(" · "),
          link: `/appointments/${appointmentId}`,
        })),
    );
  }

  revalidatePath("/appointments");
  revalidatePath("/patients");
  return {
    appointmentId,
    patient: { id: patient.id, code: patient.code, name: patient.name },
    joinUrl: `${await appUrl()}/p/join?branch=${encodeURIComponent(branch?.code ?? "")}`,
    verified,
    ...(inError ? { error: `Booked, but couldn't check the patient in: ${inError.message}` } : handOffNote ? { error: handOffNote } : {}),
  };
}
