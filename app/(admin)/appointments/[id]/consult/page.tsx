import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { EMPTY_RX, type FieldSpec, type RxItem } from "@/lib/clinical";
import { createClient } from "@/lib/supabase/server";
import { ageFrom } from "@/lib/utils";
import { ConsultForm } from "./consult-form";

export const metadata: Metadata = { title: "Consultation" };

export default async function ConsultPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("clinical", "view");
  const { id } = await params;
  const supabase = await createClient();
  const { data: a } = await supabase
    .from("appointments")
    .select("id, ref, starts_at, patient_id, patients(full_name, code, gender, date_of_birth), staff:staff_profiles!appointments_staff_id_fkey(full_name)")
    .eq("id", id)
    .maybeSingle();
  if (!a || !a.patient_id) notFound();
  const patient = a.patients as { full_name: string; code: string; gender: string | null; date_of_birth: string | null };

  const [{ data: templates }, { data: rxTemplates }, { data: consult }, { data: history }] = await Promise.all([
    supabase.from("consultation_templates").select("id, name, specialty, schema").eq("is_active", true).order("sort"),
    supabase.from("rx_templates").select("id, name, items, doctor_id").eq("is_active", true).order("name"),
    supabase.from("consultations").select("id, template_id, chief_complaint, data, diagnosis, advice, follow_up_date, prescriptions(id, items, notes, patient_visible)").eq("appointment_id", a.id).maybeSingle(),
    supabase
      .from("consultations")
      .select("id, created_at, diagnosis, appointment_id")
      .eq("patient_id", a.patient_id)
      .neq("appointment_id", a.id)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);
  const rx = ((consult?.prescriptions ?? []) as { id: string; items: RxItem[]; notes: string | null; patient_visible: boolean }[])[0];
  const age = ageFrom(patient.date_of_birth);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        eyebrow={`Consultation · ${a.ref}`}
        title={patient.full_name}
        actions={
          <Link href={`/appointments/${a.id}`} className="text-sm font-semibold text-peacock hover:underline">
            ← Appointment
          </Link>
        }
      />
      <p className="-mt-3 mb-5 text-sm text-text-muted">
        <span className="font-mono">{patient.code}</span>
        {age !== null ? ` · ${age} years` : ""}
        {patient.gender ? ` · ${patient.gender}` : ""}
        {(a.staff as { full_name: string } | null)?.full_name ? ` · ${(a.staff as { full_name: string }).full_name}` : ""}
        {history && history.length > 0 && (
          <>
            {" · earlier diagnoses: "}
            {history.flatMap((h) => h.diagnosis).filter(Boolean).slice(0, 4).join(", ") || "—"}
          </>
        )}
      </p>
      <ConsultForm
        appointmentId={a.id}
        canWrite={can(ctx, "clinical", "create")}
        canShareTemplates={ctx.isSuperAdmin}
        templates={(templates ?? []).map((t) => ({ id: t.id, name: t.name, specialty: t.specialty, schema: t.schema as FieldSpec[] }))}
        rxTemplates={(rxTemplates ?? []).map((t) => ({ id: t.id, name: t.name, items: t.items as RxItem[], mine: t.doctor_id === ctx.staff.id }))}
        initial={{
          templateId: consult?.template_id ?? templates?.[0]?.id ?? null,
          chiefComplaint: consult?.chief_complaint ?? "",
          data: (consult?.data ?? {}) as Record<string, unknown>,
          diagnosis: consult?.diagnosis ?? [],
          advice: consult?.advice ?? "",
          followUpDate: consult?.follow_up_date ?? null,
          rx: rx?.items?.length ? rx.items : [{ ...EMPTY_RX }],
          rxNotes: rx?.notes ?? "",
          rxPatientVisible: rx?.patient_visible ?? true,
          prescriptionId: rx?.id ?? null,
        }}
      />
    </div>
  );
}
