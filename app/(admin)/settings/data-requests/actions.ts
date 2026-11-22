"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth/staff";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

type Result = { error?: string; ok?: string };
const uuid = z.string().uuid();
const msg = (e: { message?: string } | null, f: string) => (e?.message ? e.message.replace(/^ERROR:\s*/i, "") : f);

export async function resolveDataRequest(id: string, status: "in_progress" | "done" | "rejected", note: string): Promise<Result> {
  const ctx = await requireStaff();
  if (!ctx.isSuperAdmin) return { error: "Only a super admin handles data requests." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_data_request", { p_request: uuid.parse(id), p_status: status, p_note: note.slice(0, 1000) });
  if (error) return { error: msg(error, "Couldn't update the request.") };
  revalidatePath("/settings/data-requests");
  return { ok: "Updated; the patient is notified in the portal." };
}

/**
 * DPDP erasure: the database anonymises the record (keeping bills and clinical records, as the law requires);
 * then the patient's photo files and portal login are removed here.
 */
export async function erasePatient(patientId: string, requestId: string | null, reason: string, confirmCode: string): Promise<Result> {
  const ctx = await requireStaff();
  if (!ctx.isSuperAdmin) return { error: "Only a super admin can erase personal data." };
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("code").eq("id", uuid.parse(patientId)).maybeSingle();
  if (!p) return { error: "Patient not found." };
  if (confirmCode.trim().toUpperCase() !== p.code.toUpperCase()) return { error: `Type the patient number ${p.code} to confirm.` };
  const { data, error } = await supabase.rpc("erase_patient", { p_patient: patientId, p_request: requestId ? uuid.parse(requestId) : (null as unknown as string), p_reason: reason.slice(0, 500) });
  if (error || !data) return { error: msg(error, "Couldn't erase.") };
  const result = data as { photos: string[]; portal_user_id: string | null };
  const admin = createAdminClient();
  let cleanup = "";
  if (result.photos?.length) {
    const { error: e } = await admin.storage.from("clinical-photos").remove(result.photos);
    if (e) cleanup += " Photo files could not all be removed; retry from Supabase storage.";
  }
  if (result.portal_user_id) {
    const { error: e } = await admin.auth.admin.deleteUser(result.portal_user_id);
    if (e) cleanup += " The portal login could not be removed.";
  }
  revalidatePath("/settings/data-requests");
  revalidatePath(`/patients/${patientId}`);
  return { ok: `Erased ${p.code}.${cleanup}` };
}
