import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { EMPTY_RX, type FieldSpec, type RxItem } from "@/lib/clinical";
import { createClient } from "@/lib/supabase/server";
import { ageFrom } from "@/lib/utils";
import { AssignTask } from "@/components/tasks/assign-task";
import { AlertNote } from "@/components/clinical/alert-note";
import { MedicalHistoryCard } from "@/components/clinical/medical-history";
import type { MedicalHistory } from "@/config/sop";
import { ConsultForm } from "./consult-form";
import { EnquiryForm } from "../../../enquiries/widgets";
import { BackLink } from "@/components/ui/back-link";
import { buttonClass } from "@/components/ui/button";
import { staffAtBranch } from "@/lib/branch-staff";
import { zonedToday } from "@/lib/time";
import { ProcedureOrder, type OrderService } from "./procedure-order";
import { FinishVisit } from "./finish-visit";
import { consultOutcomeOf } from "@/config/sop";

export const metadata: Metadata = { title: "Consultation" };

export default async function ConsultPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("clinical", "view");
  const { id } = await params;
  const supabase = await createClient();
  const { data: a } = await supabase
    .from("appointments")
    .select("id, ref, status, starts_at, patient_id, branch_id, patients(full_name, code, phone, gender, date_of_birth, alert_note, medical_history, medical_history_declared_at, medical_history_reviewed_at), staff:staff_profiles!appointments_staff_id_fkey(full_name), appointment_services(services(name))")
    .eq("id", id)
    .maybeSingle();
  if (!a || !a.patient_id) notFound();
  const patient = a.patients as {
    full_name: string;
    code: string;
    phone: string | null;
    gender: string | null;
    date_of_birth: string | null;
    alert_note: string | null;
    medical_history: MedicalHistory | null;
    medical_history_declared_at: string | null;
    medical_history_reviewed_at: string | null;
  };

  const [{ data: templates }, { data: rxTemplates }, { data: consult }, { data: history }, { data: staffRows }, { data: visitTasks }, { data: medicineRows }] = await Promise.all([
    supabase.from("consultation_templates").select("id, name, specialty, schema").eq("is_active", true).order("sort"),
    supabase.from("rx_templates").select("id, name, items, doctor_id").eq("is_active", true).order("name"),
    supabase.from("consultations").select("id, template_id, chief_complaint, data, diagnosis, advice, follow_up_date, sop, prescriptions(id, items, notes, patient_visible)").eq("appointment_id", a.id).maybeSingle(),
    supabase
      .from("consultations")
      .select("id, created_at, diagnosis, appointment_id")
      .eq("patient_id", a.patient_id)
      .neq("appointment_id", a.id)
      .order("created_at", { ascending: false })
      .limit(5),
    staffAtBranch(a.branch_id).then((data) => ({ data })),
    // Tasks from this visit, including procedures booked from it (their task sits on the new appointment).
    supabase
      .from("care_tasks")
      .select("id, title, kind, status, assigned_role, due_at, appointment_id, consultation_id, assignee:staff_profiles!care_tasks_assigned_staff_id_fkey(full_name)")
      .eq("patient_id", a.patient_id)
      .gte("created_at", a.starts_at.slice(0, 10))
      .order("created_at"),
    // Medicines the clinic stocks (prescription and over-the-counter), suggested while typing a medicine.
    supabase.from("products").select("id, name, strength, generic_name, unit").eq("is_active", true).in("kind", ["rx", "otc"]).order("name"),
  ]);
  const staffOptions = (staffRows ?? []).map((s) => ({ id: s.id, name: s.full_name, role: s.role_key }));
  const thisVisitTasks = (visitTasks ?? []).filter((t) => t.appointment_id === a.id || (consult?.id && t.consultation_id === consult.id));

  // Prescribing a procedure: treatments priced at this clinic with their usual products, who can do them, and stock here.
  const canOrder = can(ctx, "clinical", "create") && can(ctx, "appointments", "create");
  let order: { services: OrderService[]; products: { id: string; name: string; unit: string | null; onHand: number }[]; today: string } | null = null;
  if (canOrder) {
    const [{ data: oSvc }, { data: oPrices }, { data: oRecipes }, { data: oProducts }, { data: oLevels }, { data: oBranch }] = await Promise.all([
      supabase.from("services").select("id, code, name, duration_minutes, service_categories(name, sort)").eq("is_active", true).order("name"),
      supabase.from("service_branch_prices").select("service_id").eq("branch_id", a.branch_id).eq("is_available", true),
      supabase.from("consumption_recipes").select("service_id, items"),
      supabase.from("products").select("id, name, unit").eq("is_active", true).order("name"),
      supabase.from("stock_levels").select("product_id, on_hand, expired_qty").eq("branch_id", a.branch_id),
      supabase.from("branches").select("timezone").eq("id", a.branch_id).maybeSingle(),
    ]);
    const priced = new Set((oPrices ?? []).map((p) => p.service_id));
    const recipeOf = new Map((oRecipes ?? []).map((r) => [r.service_id, ((r.items ?? []) as { product_id: string; qty: number }[]).map((i) => ({ productId: i.product_id, qty: Number(i.qty) }))]));
    const stock = new Map((oLevels ?? []).map((l) => [l.product_id, Number(l.on_hand ?? 0) - Number(l.expired_qty ?? 0)]));
    order = {
      today: zonedToday(oBranch?.timezone ?? "Asia/Kolkata"),
      services: (oSvc ?? [])
        .filter((s) => priced.has(s.id) && s.code !== "CONSULT") // a consultation isn't a procedure
        .map((s) => {
          const cat = s.service_categories as { name: string; sort: number } | null;
          return { id: s.id, name: s.name, category: cat?.name ?? "Other", sort: cat?.sort ?? 99, minutes: s.duration_minutes ?? 30, recipe: recipeOf.get(s.id) ?? [] };
        })
        .sort((x, y) => x.sort - y.sort || x.name.localeCompare(y.name))
        .map(({ sort: _sort, ...s }) => s),
      products: (oProducts ?? []).map((p) => ({ id: p.id, name: p.name, unit: p.unit, onHand: stock.get(p.id) ?? 0 })),
    };
  }
  const canForward = can(ctx, "enquiries", "create");
  const [{ data: forwarded }, { data: svcList }] = canForward
    ? await Promise.all([
        supabase.from("enquiries").select("id, interest, status, counsellor:staff_profiles!enquiries_counsellor_id_fkey(full_name)").eq("patient_id", a.patient_id).in("status", ["new", "contacted", "consulted", "quoted", "negotiation"]),
        supabase.from("services").select("id, name").eq("is_active", true).order("name"),
      ])
    : [{ data: null }, { data: null }];
  const serviceNames = ((a.appointment_services ?? []) as { services: { name: string } | null }[]).map((x) => x.services?.name).filter(Boolean).join(", ");
  const rx = ((consult?.prescriptions ?? []) as { id: string; items: RxItem[]; notes: string | null; patient_visible: boolean }[])[0];
  const age = ageFrom(patient.date_of_birth);

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        eyebrow={`Consultation · ${a.ref}`}
        title={patient.full_name}
        back={<BackLink href={`/appointments/${a.id}`}>Appointment</BackLink>}
        actions={
          <span className="flex flex-wrap gap-2">
            <Link href={`/patients/${a.patient_id}?tab=chart`} className={buttonClass("secondary", "sm")}>
              Treatment chart
            </Link>
            {can(ctx, "clinical", "create") && (
              <Link href={`/patients/${a.patient_id}/plans/new${consult?.id ? `?consultation=${consult.id}` : ""}`} className={buttonClass("secondary", "sm")}>
                Treatment plan (face markup)
              </Link>
            )}
          </span>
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
      {patient.alert_note && <AlertNote patientId={a.patient_id} note={patient.alert_note} canEdit={false} />}
      <div className="mb-5">
        <MedicalHistoryCard
          patientId={a.patient_id!}
          history={patient.medical_history}
          declaredAt={patient.medical_history_declared_at}
          reviewedAt={patient.medical_history_reviewed_at}
          canEdit={false}
          compact
        />
      </div>
      <ConsultForm
        appointmentId={a.id}
        canWrite={can(ctx, "clinical", "create")}
        canShareTemplates={ctx.isSuperAdmin}
        templates={(templates ?? []).map((t) => ({ id: t.id, name: t.name, specialty: t.specialty, schema: t.schema as FieldSpec[] }))}
        rxTemplates={(rxTemplates ?? []).map((t) => ({ id: t.id, name: t.name, items: t.items as RxItem[], mine: t.doctor_id === ctx.staff.id }))}
        medicines={(medicineRows ?? []).map((m) => ({ id: m.id, name: m.name, strength: m.strength, generic: m.generic_name, unit: m.unit }))}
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
          sop: (consult?.sop ?? {}) as Record<string, boolean | string>,
          prescriptionId: rx?.id ?? null,
        }}
      />

      {can(ctx, "clinical", "create") && (
        <FinishVisit
          appointmentId={a.id}
          status={a.status}
          saved={!!consult?.id}
          procedureOrdered={thisVisitTasks.some((t) => t.kind === "procedure" && t.status !== "cancelled")}
          outcome={consultOutcomeOf(consult?.sop as Record<string, unknown> | null)}
        />
      )}

      {can(ctx, "tasks", "create") && (
        <section className="mt-6 rounded-[var(--radius-card)] border border-border bg-surface p-5">
          <h2 className="text-base font-semibold text-text">Hand off</h2>
          <p className="mb-3 text-sm text-text-muted">Send work to the team. They are notified and file a report that appears here and on the patient record.</p>
          {canOrder && order && (
            <div className="mb-4">
              <ProcedureOrder
                consultAppointmentId={a.id}
                patientId={a.patient_id}
                branchId={a.branch_id}
                today={order.today}
                services={order.services}
                performers={staffOptions.filter((s) => s.role === "technician" || s.role === "therapist" || s.role === "doctor")}
                products={order.products}
                canManual={can(ctx, "appointments", "manual_slot")}
                consultOnly={consultOutcomeOf(consult?.sop as Record<string, unknown> | null) === "consult_only"}
              />
            </div>
          )}
          {thisVisitTasks.length > 0 && (
            <ul className="mb-3 divide-y divide-border rounded-[var(--radius-control)] border border-border text-sm">
              {thisVisitTasks.map((tk) => (
                <li key={tk.id}>
                  <Link href={`/tasks/${tk.id}`} className="flex justify-between gap-3 px-3 py-2 hover:bg-shell">
                    <span>{tk.title}</span>
                    <span className="text-text-muted">
                      {(tk.assignee as { full_name: string } | null)?.full_name ?? tk.assigned_role}
                      {tk.appointment_id !== a.id && tk.due_at ? ` · ${new Date(tk.due_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}` : ""} · {tk.status.replace("_", " ")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <AssignTask
              branchId={a.branch_id}
              patientId={a.patient_id}
              staff={staffOptions}
              appointmentId={a.id}
              consultationId={consult?.id ?? null}
              defaultKind="procedure"
              defaultTitle={serviceNames ? `${serviceNames} — ${patient.full_name}` : ""}
              buttonLabel={canOrder ? "Other procedure task" : "Procedure → technician"}
            />
            {rx?.id && (
              <AssignTask
                branchId={a.branch_id}
                patientId={a.patient_id}
                staff={staffOptions}
                appointmentId={a.id}
                consultationId={consult?.id ?? null}
                prescriptionId={rx.id}
                defaultKind="dispense"
                defaultTitle={`Dispense prescription — ${patient.full_name}`}
                buttonLabel="Send Rx to pharmacy"
              />
            )}
            <AssignTask
              branchId={a.branch_id}
              patientId={a.patient_id}
              staff={staffOptions}
              appointmentId={a.id}
              consultationId={consult?.id ?? null}
              defaultKind="counselling"
              defaultTitle={`Counselling & quotation — ${patient.full_name}`}
              buttonLabel="Counselling / quotation"
            />
            <AssignTask branchId={a.branch_id} patientId={a.patient_id} staff={staffOptions} appointmentId={a.id} consultationId={consult?.id ?? null} defaultKind="follow_up" buttonLabel="Other task" />
          </div>
        </section>
      )}

      {canForward && (
        <section className="mt-6 rounded-[var(--radius-card)] border border-border bg-surface p-5">
          <h2 className="text-base font-semibold text-text">Forward to counsellor</h2>
          <p className="mb-3 text-sm text-text-muted">Puts the recommended treatment into the counsellor&apos;s enquiry pipeline for a quotation and follow-up.</p>
          {(forwarded ?? []).length > 0 && (
            <ul className="mb-3 divide-y divide-border rounded-[var(--radius-control)] border border-border text-sm">
              {(forwarded ?? []).map((f) => (
                <li key={f.id}>
                  <Link href={`/enquiries/${f.id}`} className="flex justify-between gap-3 px-3 py-2 hover:bg-shell">
                    <span className="truncate">{f.interest}</span>
                    <span className="shrink-0 text-text-muted">
                      {(f.counsellor as { full_name: string } | null)?.full_name ?? "unassigned"} · {f.status}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <EnquiryForm
            branchId={a.branch_id}
            me={ctx.staff.id}
            counsellors={staffOptions.filter((s) => s.role === "counsellor" || s.role === "branch_manager")}
            services={(svcList ?? []).map((s) => ({ id: s.id, name: s.name }))}
            preset={{ patientId: a.patient_id, consultationId: consult?.id ?? null, name: patient.full_name, phone: patient.phone ?? "", source: "doctor", interest: serviceNames ? `Recommended: ${serviceNames}` : "" }}
          />
        </section>
      )}
    </div>
  );
}
