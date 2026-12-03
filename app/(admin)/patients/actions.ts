"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { uuidv7 } from "@/lib/utils";
import { createPatientSchema, fieldErrors, medicalHistoryErrors, patientSchema, toRow, type PatientFormState } from "./schema";

const formValues = (formData: FormData) =>
  Object.fromEntries([...formData.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));

/**
 * The patient already using this mobile number. Staff only see patients of their own branches, so for a
 * patient of another branch we learn just the branch name (patient_phone_conflicts never returns them).
 */
async function phoneConflict(phone: string): Promise<{ existing?: { id: string; code: string; name: string }; otherBranch?: string | null }> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("patient_phone_conflicts", { p_phones: [phone] });
  const row = data?.[0];
  if (!row) return {};
  if (row.visible && row.patient_id && row.code && row.full_name) return { existing: { id: row.patient_id, code: row.code, name: row.full_name } };
  return { otherBranch: row.branch_name };
}

const otherBranchMessage = (branch: string | null | undefined) =>
  `This mobile number is already registered at ${branch ?? "another branch"}. Ask a super admin to share the patient with your branch.`;

export async function createPatient(_prev: PatientFormState, formData: FormData): Promise<PatientFormState> {
  const ctx = await requireStaff();
  const values = formValues(formData);
  if (!can(ctx, "patients", "create")) return { error: "You don't have permission to register patients.", values };

  const parsed = createPatientSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: { ...medicalHistoryErrors(values), ...fieldErrors(parsed.error) }, values };
  if (!ctx.branches.some((b) => b.id === parsed.data.registered_branch_id)) {
    return { fieldErrors: { registered_branch_id: "You can't register patients at that branch." }, values };
  }

  // Say who already has this number before trying (the insert alone can't name another branch).
  const conflict = await phoneConflict(parsed.data.phone);
  if (conflict.existing) return { error: "A patient with this mobile number is already registered.", existing: conflict.existing, values };
  if (conflict.otherBranch !== undefined) return { error: otherBranchMessage(conflict.otherBranch), values };

  // The id is made here and the row isn't read back: the patient becomes visible through a trigger.
  const id = uuidv7();
  const supabase = await createClient();
  const { error } = await supabase.from("patients").insert({
    id,
    ...toRow(parsed.data),
    business_id: ctx.staff.businessId,
    registered_branch_id: parsed.data.registered_branch_id,
    medical_history_declared_at: new Date().toISOString(),
    medical_history_declared_by: ctx.staff.id,
  });

  if (error) {
    if (error.code === "23505") {
      const c = await phoneConflict(parsed.data.phone);
      if (c.existing) return { error: "A patient with this mobile number is already registered.", existing: c.existing, values };
      return { error: otherBranchMessage(c.otherBranch), values };
    }
    return { error: "Couldn't register the patient. Please try again.", values };
  }

  revalidatePath("/patients");
  redirect(`/patients/${id}?created=1`);
}

export async function updatePatient(patientId: string, _prev: PatientFormState, formData: FormData): Promise<PatientFormState> {
  const ctx = await requireStaff();
  const values = formValues(formData);
  if (!can(ctx, "patients", "edit")) return { error: "You don't have permission to edit patients.", values };

  const parsed = patientSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: { ...medicalHistoryErrors(values), ...fieldErrors(parsed.error) }, values };

  const supabase = await createClient();
  const { data: current } = await supabase.from("patients").select("phone").eq("id", patientId).maybeSingle();
  if (!current) return { error: "Patient not found.", values };
  if (current.phone !== parsed.data.phone && !can(ctx, "patients", "change_phone")) {
    return {
      fieldErrors: { phone: "Only a branch manager or admin can change the mobile number — it's the patient's portal login." },
      values,
    };
  }

  const { error } = await supabase
    .from("patients")
    .update({ ...toRow(parsed.data), medical_history_declared_at: new Date().toISOString(), medical_history_declared_by: ctx.staff.id })
    .eq("id", patientId);
  if (error) {
    if (error.code === "23505") {
      const c = await phoneConflict(parsed.data.phone);
      if (c.existing) return { error: "Another patient already uses this mobile number.", existing: c.existing, values };
      return { error: otherBranchMessage(c.otherBranch), values };
    }
    return { error: "Couldn't save the changes. Please try again.", values };
  }

  revalidatePath(`/patients/${patientId}`);
  redirect(`/patients/${patientId}?saved=1`);
}

/** Super admin: let another branch see this patient (or stop). Branches linked by a visit or bill stay. */
export async function setPatientBranchShare(patientId: string, branchId: string, shared: boolean): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!ctx.isSuperAdmin) return { error: "Only a super admin can share a patient with another branch." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_patient_branch_share", { p_patient: patientId, p_branch: branchId, p_shared: shared });
  if (error) return { error: "Couldn't change the sharing. Please try again." };
  revalidatePath(`/patients/${patientId}`);
  return {};
}

export async function setPatientActive(patientId: string, active: boolean) {
  const ctx = await requireStaff();
  if (!can(ctx, "patients", "edit")) return;
  const supabase = await createClient();
  await supabase.from("patients").update({ is_active: active }).eq("id", patientId);
  revalidatePath(`/patients/${patientId}`);
}

/** The note staff must see before every visit (allergy, sensitivity, preferences). Empty clears it. */
export async function setAlertNote(patientId: string, note: string): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "patients", "edit")) return { error: "You don't have permission to edit patients." };
  const clean = note.trim().slice(0, 300);
  const supabase = await createClient();
  const { error } = await supabase.from("patients").update({ alert_note: clean || null }).eq("id", patientId);
  if (error) return { error: "Couldn't save the note." };
  revalidatePath(`/patients/${patientId}`);
  return {};
}

/** Family link (PRD §6.15): guardian = may open and book for the relative in the patient portal. */
export async function linkFamily(patientId: string, relativeLookup: string, relation: string, guardian: boolean): Promise<{ error?: string; ok?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "patients", "edit")) return { error: "You don't have permission to change family links." };
  const lookup = relativeLookup.trim();
  if (lookup.length < 3) return { error: "Enter the relative's patient number or mobile." };
  const rel = relation.trim().slice(0, 40);
  if (!rel) return { error: "Choose the relation." };
  const supabase = await createClient();
  const digits = lookup.replace(/\D/g, "");
  const phone = digits.length >= 10 ? `+91${digits.slice(-10)}` : null;
  const { data: rows } = await supabase
    .from("patients")
    .select("id, code, full_name")
    // Patient numbers are letters, digits and hyphens; anything else could add PostgREST filter conditions.
    .or(phone ? `code.eq.${lookup.toUpperCase().replace(/[^A-Z0-9-]/g, "")},phone.eq.${phone}` : `code.eq.${lookup.toUpperCase().replace(/[^A-Z0-9-]/g, "")}`)
    .limit(2);
  const relative = rows?.[0];
  if (!relative) return { error: "No patient with that number. Register them first." };
  if ((rows?.length ?? 0) > 1) return { error: "More than one patient matches; use the patient number." };
  if (relative.id === patientId) return { error: "That is the same patient." };
  const { error } = await supabase.from("patient_family").insert({ patient_id: patientId, relative_patient_id: relative.id, relation: rel, is_guardian: guardian });
  if (error) return { error: error.code === "23505" ? "Already linked." : "Couldn't link the family member." };
  revalidatePath(`/patients/${patientId}`);
  return { ok: `${relative.full_name} linked.` };
}

export async function unlinkFamily(patientId: string, relativeId: string): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "patients", "edit")) return { error: "You don't have permission to change family links." };
  const supabase = await createClient();
  const { error } = await supabase.from("patient_family").delete().eq("patient_id", patientId).eq("relative_patient_id", relativeId);
  if (error) return { error: "Couldn't remove the link." };
  revalidatePath(`/patients/${patientId}`);
  return {};
}
