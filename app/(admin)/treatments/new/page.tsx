import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { MedicalHistoryCard } from "@/components/clinical/medical-history";
import { TreatmentRecordForm, type TxService } from "@/components/clinical/treatment-record-form";
import type { MedicalHistory } from "@/config/sop";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { BackLink } from "@/components/ui/back-link";

export const metadata: Metadata = { title: "Record treatment" };

type ServiceRow = { id: string; name: string; equipment_kind: string | null; aftercare: string | null; protocol: string | null };
const toSvc = (s: ServiceRow | null): TxService[] => (s ? [{ id: s.id, name: s.name, equipmentKind: s.equipment_kind, aftercare: s.aftercare, protocol: s.protocol, recipe: [] }] : []);
const SVC = "services(id, name, equipment_kind, aftercare, protocol)";

/** SOP 4.4 treatment record for an appointment, a package session or a procedure care task. */
export default async function NewTreatmentPage({ searchParams }: { searchParams: Promise<{ appointment?: string; session?: string; task?: string }> }) {
  const ctx = await requireStaff();
  const sp = await searchParams;
  const uuid = /^[0-9a-f-]{36}$/i;
  const supabase = await createClient();

  let patientId: string | null = null;
  let branchId: string | null = null;
  let appointmentId: string | null = null;
  let sessionId: string | null = null;
  let taskId: string | null = null;
  let services: TxService[] = [];
  let initialParams: { label: string; value: string }[] = [];
  // Products the doctor chose when prescribing the procedure: they replace the clinic's usual recipe.
  let planned: { serviceId: string | null; items: { productId: string; qty: number }[] } | null = null;
  const plannedFrom = (details: unknown) => {
    const d = details as { service_id?: string; products?: { product_id: string; qty: number }[] } | null;
    return d?.products?.length ? { serviceId: d.service_id ?? null, items: d.products.map((x) => ({ productId: x.product_id, qty: Number(x.qty) })) } : null;
  };
  let back = "/appointments";
  let title = "Treatment";

  if (sp.task && uuid.test(sp.task)) {
    const { data: t } = await supabase.from("care_tasks").select("id, title, patient_id, branch_id, appointment_id, package_session_id, details, status").eq("id", sp.task).maybeSingle();
    if (!t?.patient_id) notFound();
    taskId = t.id;
    patientId = t.patient_id;
    branchId = t.branch_id;
    appointmentId = t.appointment_id;
    sessionId = t.package_session_id;
    initialParams = ((t.details as { parameters?: { label: string; value: string }[] } | null)?.parameters ?? []).filter((p) => p.label);
    planned = plannedFrom(t.details);
    back = `/tasks/${t.id}`;
    title = t.title;
  } else if (sp.session && uuid.test(sp.session)) {
    const { data: s } = await supabase
      .from("package_instance_sessions")
      .select(`id, name, seq, appointment_id, package_instances(patient_id, branch_id, packages(name)), package_instance_session_services(${SVC})`)
      .eq("id", sp.session)
      .maybeSingle();
    const inst = s?.package_instances as { patient_id: string; branch_id: string; packages: { name: string } | null } | null;
    if (!s || !inst) notFound();
    sessionId = s.id;
    patientId = inst.patient_id;
    branchId = inst.branch_id;
    appointmentId = s.appointment_id;
    services = ((s.package_instance_session_services ?? []) as { services: ServiceRow | null }[]).flatMap((x) => toSvc(x.services));
    back = `/patients/${inst.patient_id}?tab=packages`;
    title = `${inst.packages?.name ?? "Package"} · session ${s.seq}`;
  } else if (sp.appointment && uuid.test(sp.appointment)) {
    const { data: a } = await supabase.from("appointments").select(`id, ref, patient_id, branch_id, appointment_services(${SVC})`).eq("id", sp.appointment).maybeSingle();
    if (!a?.patient_id) notFound();
    appointmentId = a.id;
    patientId = a.patient_id;
    branchId = a.branch_id;
    services = ((a.appointment_services ?? []) as { services: ServiceRow | null }[]).flatMap((x) => toSvc(x.services));
    back = `/appointments/${a.id}`;
    title = `Appointment ${a.ref ?? ""}`.trim();
  }
  if (!patientId || !branchId) notFound();

  // Fill services from the linked appointment when the task/session didn't carry any.
  if (!services.length && appointmentId) {
    const { data: a } = await supabase.from("appointments").select(`appointment_services(${SVC})`).eq("id", appointmentId).maybeSingle();
    services = ((a?.appointment_services ?? []) as { services: ServiceRow | null }[]).flatMap((x) => toSvc(x.services));
  }

  // Recording straight from a prescribed procedure appointment: use the doctor's product list too.
  if (!taskId && appointmentId) {
    const { data: ordered } = await supabase
      .from("care_tasks")
      .select("id, details, status, assigned_staff_id, assigned_role")
      .eq("appointment_id", appointmentId)
      .eq("kind", "procedure")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    planned = plannedFrom(ordered?.details);
    // Recording it from the appointment also files the technician's task, when it is theirs to file.
    const mine = ordered && (ordered.assigned_staff_id === ctx.staff.id || (!ordered.assigned_staff_id && ordered.assigned_role === ctx.staff.roleKey) || ctx.isSuperAdmin);
    if (mine && (ordered.status === "open" || ordered.status === "in_progress")) taskId = ordered.id;
  }

  if (services.length) {
    const { data: recipes } = await supabase.from("consumption_recipes").select("service_id, items").in("service_id", services.map((s) => s.id));
    for (const s of services) {
      const r = (recipes ?? []).find((x) => x.service_id === s.id);
      s.recipe = ((r?.items ?? []) as { product_id: string; qty: number }[]).map((i) => ({ productId: i.product_id, qty: Number(i.qty) }));
    }
    if (planned) {
      const target = services.find((s) => s.id === planned!.serviceId) ?? services[0]!;
      target.recipe = planned.items;
      // Open on the prescribed treatment.
      services = [target, ...services.filter((s) => s !== target)];
    }
  }

  const [{ data: patient }, { data: equipment }, { data: products }, { data: levels }, { data: parts }, { data: signoff }, { data: docs }, { data: accepted }] = await Promise.all([
    supabase.from("patients").select("id, full_name, code, medical_history, medical_history_declared_at, medical_history_reviewed_at").eq("id", patientId).maybeSingle(),
    supabase.from("equipment").select("id, name, kind, status").eq("branch_id", branchId).eq("is_active", true).order("name"),
    supabase.from("products").select("id, name, unit").eq("is_active", true).order("name"),
    supabase.from("stock_levels").select("product_id, on_hand, expired_qty").eq("branch_id", branchId),
    supabase.from("body_parts").select("id, name, parent_id").eq("is_active", true).order("sort"),
    supabase.from("settings").select("value").is("branch_id", null).eq("key", "packages.signoff_otp").maybeSingle(),
    supabase.from("consent_documents").select("id, kind, title, service_id").eq("status", "published").in("kind", ["treatment", "procedure"]),
    supabase.from("consent_acceptances").select("consent_document_id").eq("patient_id", patientId),
  ]);
  if (!patient) notFound();

  const stock = new Map((levels ?? []).map((l) => [l.product_id, Number(l.on_hand ?? 0) - Number(l.expired_qty ?? 0)]));
  const signed = new Set((accepted ?? []).map((a) => a.consent_document_id));
  const serviceIds = new Set(services.map((s) => s.id));
  const missingConsents = (docs ?? []).filter((d) => !signed.has(d.id) && (d.kind === "treatment" || (d.service_id && serviceIds.has(d.service_id))));

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow={`Treatment record · ${patient.full_name} (${patient.code})`}
        title={title}
        back={<BackLink href={back}>Back</BackLink>}
      />
      <div className="mb-5">
        <MedicalHistoryCard patientId={patient.id} history={(patient.medical_history ?? null) as MedicalHistory | null} declaredAt={patient.medical_history_declared_at} reviewedAt={patient.medical_history_reviewed_at} canEdit={false} compact />
      </div>
      {missingConsents.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-status-no-show/40 bg-status-no-show-tint px-4 py-3 text-sm text-status-no-show">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          <span className="flex-1">Informed consent needed before treatment: {missingConsents.map((d) => d.title).join(", ")}.</span>
          <Link href={`/patients/${patient.id}?tab=consents`} className="font-semibold underline">
            Capture consent
          </Link>
        </div>
      )}
      {!can(ctx, "clinical", "treat") ? (
        <Card>
          <EmptyState title="Treatment records are written by clinical staff">Doctors, therapists and technicians record what was done.</EmptyState>
        </Card>
      ) : (
        <TreatmentRecordForm
          context={{ branchId, patientId, appointmentId, sessionId, taskId }}
          services={services}
          equipment={(equipment ?? []).map((e) => ({ id: e.id, name: e.name, kind: e.kind, status: e.status }))}
          products={(products ?? []).map((p) => ({ id: p.id, name: p.name, unit: p.unit, onHand: stock.get(p.id) ?? 0 }))}
          bodyParts={(parts ?? []).map((b) => ({ id: b.id, name: b.name, parentId: b.parent_id }))}
          initialParams={initialParams}
          signoffEnabled={!!sessionId && signoff?.value === true}
          performer={{ name: ctx.staff.fullName, role: ctx.staff.roleLabel, at: new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) }}
          defaultProcedure={sp.task ? title : undefined}
          doneHref={back}
        />
      )}
    </div>
  );
}
