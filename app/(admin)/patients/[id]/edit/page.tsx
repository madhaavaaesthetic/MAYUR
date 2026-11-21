import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/card";
import type { MedicalHistory } from "@/config/sop";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { updatePatient } from "../../actions";
import { listDoctors } from "../../data";
import { PatientForm } from "../../patient-form";

export const metadata: Metadata = { title: "Edit patient" };

export default async function EditPatientPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("patients", "edit");
  const { id } = await params;
  const supabase = await createClient();
  const { data: p } = await supabase.from("patients").select("*").eq("id", id).maybeSingle();
  if (!p) notFound();

  const address = (p.address ?? {}) as { line1?: string | null; city?: string | null; postal_code?: string | null };
  const initial: Record<string, string> = {
    full_name: p.full_name,
    phone: p.phone?.replace(/^\+91/, "") ?? "",
    email: p.email ?? "",
    gender: p.gender ?? "",
    date_of_birth: p.date_of_birth ?? "",
    profession: p.profession ?? "",
    source: p.source ?? "",
    referred_by: p.referred_by ?? "",
    assigned_doctor_id: p.assigned_doctor_id ?? "",
    address_line: address.line1 ?? "",
    city: address.city ?? "",
    postal_code: address.postal_code ?? "",
    tags: p.tags.join(", "),
    notes: p.notes ?? "",
    // A declared list that is null means "None" was ticked.
    ...(() => {
      const mh = (p.medical_history ?? null) as MedicalHistory | null;
      const declared = !!p.medical_history_declared_at;
      const list = (key: "conditions" | "allergies" | "medications") => ({
        [`mh_${key}`]: mh?.[key] ?? "",
        [`mh_${key}_none`]: declared && !mh?.[key] ? "on" : "",
      });
      return { ...list("conditions"), ...list("allergies"), ...list("medications"), mh_pregnancy: mh?.pregnancy ?? "", mh_notes: mh?.notes ?? "" };
    })(),
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow={p.code} title={`Edit ${p.full_name}`} />
      <PatientForm
        action={updatePatient.bind(null, p.id)}
        initial={initial}
        doctors={await listDoctors()}
        phoneLocked={!can(ctx, "patients", "change_phone")}
        submitLabel="Save changes"
        cancelHref={`/patients/${p.id}`}
      />
    </div>
  );
}
