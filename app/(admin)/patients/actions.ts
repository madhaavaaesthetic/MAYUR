"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { createPatientSchema, fieldErrors, patientSchema, toRow, type PatientFormState } from "./schema";

const formValues = (formData: FormData) =>
  Object.fromEntries([...formData.entries()].map(([k, v]) => [k, typeof v === "string" ? v : ""]));

async function findByPhone(phone: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("patients").select("id, code, full_name").eq("phone", phone).maybeSingle();
  return data ? { id: data.id, code: data.code, name: data.full_name } : undefined;
}

export async function createPatient(_prev: PatientFormState, formData: FormData): Promise<PatientFormState> {
  const ctx = await requireStaff();
  const values = formValues(formData);
  if (!can(ctx, "patients", "create")) return { error: "You don't have permission to register patients.", values };

  const parsed = createPatientSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  if (!ctx.branches.some((b) => b.id === parsed.data.registered_branch_id)) {
    return { fieldErrors: { registered_branch_id: "You can't register patients at that branch." }, values };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("patients")
    .insert({
      ...toRow(parsed.data),
      business_id: ctx.staff.businessId,
      registered_branch_id: parsed.data.registered_branch_id,
      medical_history_declared_at: new Date().toISOString(),
      medical_history_declared_by: ctx.staff.id,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      return { error: "A patient with this mobile number is already registered.", existing: await findByPhone(parsed.data.phone), values };
    }
    return { error: "Couldn't register the patient. Please try again.", values };
  }

  revalidatePath("/patients");
  redirect(`/patients/${data.id}?created=1`);
}

export async function updatePatient(patientId: string, _prev: PatientFormState, formData: FormData): Promise<PatientFormState> {
  const ctx = await requireStaff();
  const values = formValues(formData);
  if (!can(ctx, "patients", "edit")) return { error: "You don't have permission to edit patients.", values };

  const parsed = patientSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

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
      return { error: "Another patient already uses this mobile number.", existing: await findByPhone(parsed.data.phone), values };
    }
    return { error: "Couldn't save the changes. Please try again.", values };
  }

  revalidatePath(`/patients/${patientId}`);
  redirect(`/patients/${patientId}?saved=1`);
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
