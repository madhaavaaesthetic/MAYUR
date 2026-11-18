"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { maskPhone } from "@/lib/auth/portal";
import { MessageCentralError, sendOtp, validateOtp } from "@/lib/integrations/messagecentral";
import { reschedulePlan, type SessionStatus } from "@/lib/packages";
import { createClient } from "@/lib/supabase/server";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function friendly(error: { message: string; code?: string } | null, fallback: string) {
  if (!error) return fallback;
  if (/violates check constraint/.test(error.message)) return fallback;
  if (["23514", "42501", "P0001"].includes(error.code ?? "")) return error.message;
  return fallback;
}

async function revalidateFor(instanceId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("package_instances").select("patient_id").eq("id", instanceId).maybeSingle();
  if (data) revalidatePath(`/patients/${data.patient_id}`);
}

/** Moves one session; later unbooked sessions keep their spacing (lib/packages reschedulePlan). */
export async function moveSession(instanceId: string, seq: number, newDate: string, reason: string): Promise<{ error?: string; moved?: number }> {
  const ctx = await requireStaff();
  if (!can(ctx, "appointments", "edit")) return { error: "You don't have permission to reschedule." };
  if (!date.safeParse(newDate).success) return { error: "Pick a date." };
  const supabase = await createClient();
  const { data: sessions } = await supabase
    .from("package_instance_sessions")
    .select("seq, planned_date, status")
    .eq("instance_id", uuid.parse(instanceId))
    .order("seq");
  let changes;
  try {
    changes = reschedulePlan(
      (sessions ?? []).map((s) => ({ seq: s.seq, plannedDate: s.planned_date, status: s.status as SessionStatus })),
      seq,
      newDate,
    );
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Can't move this session." };
  }
  if (!changes.length) return { moved: 0 };
  const { error } = await supabase.rpc("reschedule_package_sessions", {
    p_instance: instanceId,
    p_changes: changes.map((c) => ({ seq: c.seq, planned_date: c.plannedDate })),
    p_reason: reason.trim().slice(0, 300),
  });
  if (error) return { error: friendly(error, "Couldn't move the session.") };
  await revalidateFor(instanceId);
  return { moved: changes.length };
}

export async function completeSession(sessionId: string, note: string): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "appointments", "edit")) return { error: "You don't have permission to do this." };
  const supabase = await createClient();
  const { data: s } = await supabase.from("package_instance_sessions").select("instance_id").eq("id", uuid.parse(sessionId)).maybeSingle();
  const { error } = await supabase.rpc("complete_package_session", { p_session: sessionId, p_note: note.trim().slice(0, 300) });
  if (error) return { error: friendly(error, "Couldn't mark the session done.") };
  if (s) await revalidateFor(s.instance_id);
  return {};
}

/** Sends the patient an SMS OTP to sign off a session (OTP is the only SMS MAYUR sends). */
export async function sendSessionSignoffOtp(sessionId: string): Promise<{ error?: string; masked?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "appointments", "edit")) return { error: "You don't have permission to do this." };
  const supabase = await createClient();
  const { data: s } = await supabase
    .from("package_instance_sessions")
    .select("id, package_instances(patients(phone))")
    .eq("id", uuid.parse(sessionId))
    .maybeSingle();
  const phone = ((s?.package_instances as { patients: { phone: string | null } | null } | null)?.patients?.phone) ?? null;
  if (!phone) return { error: "This patient has no mobile number on file." };
  try {
    const { verificationId } = await sendOtp(phone, "SMS");
    const masked = maskPhone(phone);
    const { error } = await supabase.rpc("start_session_signoff", { p_session: sessionId, p_verification_id: verificationId, p_phone_masked: masked });
    if (error) return { error: friendly(error, "Couldn't start the sign-off.") };
    return { masked };
  } catch (e) {
    return { error: e instanceof MessageCentralError ? e.message : "Couldn't send the code." };
  }
}

/**
 * Completes a session (or adds details to one completed through its appointment): body areas, note,
 * and — if a code is given — the patient's OTP sign-off, validated against the code MAYUR sent.
 */
export async function completeSessionWithDetails(
  sessionId: string,
  input: { bodyPartIds: string[]; note: string; otp: string | null },
): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "appointments", "edit")) return { error: "You don't have permission to do this." };
  const parts = z.array(uuid).max(60).safeParse(input.bodyPartIds);
  if (!parts.success) return { error: "Invalid body areas." };
  const supabase = await createClient();
  const { data: s } = await supabase.from("package_instance_sessions").select("instance_id, signoff").eq("id", uuid.parse(sessionId)).maybeSingle();
  if (!s) return { error: "Session not found." };

  let signedOff = false;
  if (input.otp) {
    const verificationId = (s.signoff as { verification_id?: string } | null)?.verification_id;
    if (!verificationId) return { error: "Send the code to the patient first." };
    try {
      const result = await validateOtp(verificationId, input.otp.replace(/\D/g, ""));
      if (result === "wrong_code") return { error: "That code isn't right." };
      if (result !== "verified") return { error: "The code has expired. Send a new one." };
      signedOff = true;
    } catch (e) {
      return { error: e instanceof MessageCentralError ? e.message : "Couldn't check the code." };
    }
  }
  const { error } = await supabase.rpc("record_session_completion", {
    p_session: sessionId,
    p_body_parts: parts.data,
    p_note: input.note.trim().slice(0, 500),
    p_signed_off: signedOff,
  });
  if (error) return { error: friendly(error, "Couldn't save the session.") };
  await revalidateFor(s.instance_id);
  return {};
}

export async function setPackageStatus(instanceId: string, status: "paused" | "active" | "discontinued", reason: string): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, status === "discontinued" ? "billing" : "appointments", status === "discontinued" ? "approve" : "edit")) {
    return { error: status === "discontinued" ? "Only a manager can discontinue a package." : "You don't have permission to do this." };
  }
  if (!reason.trim()) return { error: "Give a reason." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_package_status", { p_instance: uuid.parse(instanceId), p_status: status, p_reason: reason.trim().slice(0, 300) });
  if (error) return { error: friendly(error, "Couldn't update the package.") };
  await revalidateFor(instanceId);
  return {};
}
