import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { CalendarDays, Clock, DoorOpen, Stethoscope } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Avatar, Badge, Card, CardHeader } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form";
import { INVOICE_STATUSES, type InvoiceStatus } from "@/config/billing";
import { APPOINTMENT_STATUSES, APPOINTMENT_TYPES, type AppointmentStatus, type AppointmentType } from "@/config/statuses";
import { can, requirePermission } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { branchProviders } from "@/lib/scheduling";
import { createClient } from "@/lib/supabase/server";
import { minutesLabel, zonedParts, zonedToday } from "@/lib/time";
import { formatDate, formatDateTime, formatPhone } from "@/lib/utils";
import { approveAppointment } from "../actions";
import { AssignTask } from "@/components/tasks/assign-task";
import { AlertNote } from "@/components/clinical/alert-note";
import { AppointmentActions } from "./appointment-actions";
import { JourneyStepper, type JourneyStep } from "@/components/appointments/journey-stepper";
import { RescheduleLinkButton } from "@/components/appointments/reschedule-link";
import { FeedbackForm, ReviewPrompt } from "../../quality/widgets";
import { reviewSettings } from "@/lib/settings";
import { staffAtBranch } from "@/lib/branch-staff";

export const metadata: Metadata = { title: "Appointment" };

export default async function AppointmentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ booked?: string; session?: string }> }) {
  const ctx = await requirePermission("appointments", "view");
  const { id } = await params;
  const { booked, session } = await searchParams;
  const supabase = await createClient();

  const { data: a } = await supabase
    .from("appointments")
    .select(
      "*, patients(id, full_name, code, phone, alert_note, medical_history_declared_at), staff:staff_profiles!appointments_staff_id_fkey(full_name), booker:staff_profiles!appointments_booked_by_fkey(full_name), rooms(name), branches(id, name, code, timezone), appointment_services(duration_minutes, service_id, services(name))",
    )
    .eq("id", id)
    .maybeSingle();
  if (!a) notFound();

  const branch = a.branches as { id: string; name: string; code: string; timezone: string };
  const patient = a.patients as { id: string; full_name: string; code: string; phone: string | null; alert_note: string | null; medical_history_declared_at: string | null } | null;
  const tz = branch.timezone;
  const s = zonedParts(a.starts_at, tz);
  const e = zonedParts(a.ends_at, tz);
  const status = a.status as AppointmentStatus;
  const st = APPOINTMENT_STATUSES[status];
  const services = (a.appointment_services ?? []) as { duration_minutes: number; services: { name: string } | null }[];
  const duration = Math.round((new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60_000);

  const seeBilling = !!patient && can(ctx, "billing", "view");
  const [{ data: history }, providers, { data: rooms }, { data: open }, { data: visitInvoices }] = await Promise.all([
    supabase.from("appointment_status_history").select("id, from_status, to_status, at, note, staff_profiles(full_name)").eq("appointment_id", a.id).order("at"),
    branchProviders(branch.id),
    supabase.from("rooms").select("id, name").eq("branch_id", branch.id).eq("is_active", true).order("name"),
    seeBilling
      ? supabase.from("invoices").select("balance_paise").eq("patient_id", patient!.id).in("status", ["unpaid", "partial"])
      : Promise.resolve({ data: [] as { balance_paise: number }[] }),
    seeBilling
      ? supabase.from("invoices").select("id, number, status, total_paise").eq("appointment_id", a.id).neq("status", "void")
      : Promise.resolve({ data: [] as { id: string; number: string; status: string; total_paise: number }[] }),
  ]);
  const dues = (open ?? []).reduce((s, i) => s + i.balance_paise, 0);
  const { data: pkgSession } = await supabase
    .from("package_instance_sessions")
    .select("seq, name, package_instances(name, total_sessions)")
    .eq("appointment_id", a.id)
    .maybeSingle();
  const pkgInst = pkgSession?.package_instances as { name: string; total_sessions: number } | null;
  const [{ data: visitTasks }, { data: staffRows }, { data: txRecords }] = await Promise.all([
    supabase.from("care_tasks").select("id, title, status, priority, assigned_role, assignee:staff_profiles!care_tasks_assigned_staff_id_fkey(full_name)").eq("appointment_id", a.id).order("created_at"),
    can(ctx, "tasks", "create")
      ? staffAtBranch(branch.id).then((data) => ({ data }))
      : Promise.resolve({ data: [] as { id: string; full_name: string; role_key: string }[] }),
    supabase.from("treatment_records").select("id, procedure_name, performer_name, performer_role, performed_at, follow_up_date, no_follow_up_reason").eq("appointment_id", a.id).order("performed_at"),
  ]);

  // SOP 3.1 patient journey for this visit.
  const serviceIds = ((a.appointment_services ?? []) as { service_id: string }[]).map((x) => x.service_id);
  const { data: fb } = patient ? await supabase.from("patient_feedback").select("id, rating, review_requested_at").eq("appointment_id", a.id).maybeSingle() : { data: null };
  const review = patient ? await reviewSettings(branch.id) : { url: null, minRating: 4 };
  const [{ data: consults }, { data: plans }, { data: cDocs }, { data: cAcc }, { data: orderedBy }] = patient
    ? await Promise.all([
        supabase.from("consultations").select("id, appointment_id, follow_up_date").eq("patient_id", patient.id).order("created_at", { ascending: false }).limit(5),
        supabase.from("treatment_plans").select("id, status").eq("patient_id", patient.id).neq("status", "declined").limit(5),
        supabase.from("consent_documents").select("id, kind, service_id").eq("status", "published").in("kind", ["treatment", "procedure"]),
        supabase.from("consent_acceptances").select("consent_document_id").eq("patient_id", patient.id),
        // A procedure came from a consultation when its task points at one (the doctor's "Prescribe procedure").
        supabase.from("care_tasks").select("consultation_id").eq("appointment_id", a.id).not("consultation_id", "is", null).limit(1),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }, { data: [] }];
  const signedDocs = new Set((cAcc ?? []).map((x) => x.consent_document_id));
  const consentMissing = (cDocs ?? []).filter((d) => !signedDocs.has(d.id) && (d.kind === "treatment" || (d.service_id && serviceIds.includes(d.service_id)))).length;
  const isProcedure = a.type === "procedure";
  // Procedure only (booked or walked in for the procedure, or a package session): no consultation or
  // counselling steps; those belong to visits that start with the doctor.
  const doctorOrdered = (orderedBy ?? []).length > 0;
  const procedureOnly = isProcedure && !doctorOrdered;
  const thisConsult = (consults ?? []).find((c) => c.appointment_id === a.id);
  const tx = txRecords ?? [];
  const journey: JourneyStep[] = patient
    ? [
        { key: "booking", label: "Booking", owner: "Reception", done: true },
        { key: "registration", label: "Registration", owner: "Reception", done: !!patient.medical_history_declared_at, note: patient.medical_history_declared_at ? undefined : "Medical history missing", href: `/patients/${patient.id}/edit` },
        ...(procedureOnly
          ? []
          : [
              { key: "consultation", label: "Consultation", owner: "Doctor", done: isProcedure ? doctorOrdered || (consults ?? []).length > 0 : !!thisConsult, href: `/appointments/${a.id}/consult` },
              { key: "plan", label: "Recommendation", owner: "Doctor", done: (plans ?? []).length > 0 || !!thisConsult || isProcedure },
            ]),
        ...(isProcedure
          ? [
              ...(procedureOnly
                ? []
                : [{ key: "counselling", label: "Counselling & cost", owner: "Counsellor", done: (plans ?? []).some((p) => p.status === "accepted" || p.status === "completed") || (visitInvoices ?? []).length > 0 || !!pkgSession }]),
              { key: "consent", label: "Informed consent", owner: "Clinical", done: consentMissing === 0, note: consentMissing ? `${consentMissing} form(s) to sign` : undefined, href: `/patients/${patient.id}?tab=consents` },
              { key: "billing", label: "Billing & payment", owner: "Reception / Accounts", done: (visitInvoices ?? []).length > 0 || !!pkgSession, href: `/billing/new?appointment=${a.id}` },
              { key: "treatment", label: "Treatment", owner: "Clinical", done: tx.length > 0, href: `/treatments/new?appointment=${a.id}` },
              { key: "aftercare", label: "Aftercare", owner: "Clinical", done: tx.length > 0 },
            ]
          : []),
        {
          key: "followup",
          label: "Follow-up",
          owner: "Reception / Clinical",
          done: tx.some((r) => r.follow_up_date || r.no_follow_up_reason) || !!thisConsult?.follow_up_date || (!isProcedure && !!thisConsult),
        },
      ]
    : [];

  return (
    <div className="mx-auto max-w-5xl">
      {booked && (
        <div className="mb-5">
          <FormMessage tone={session === "unlinked" ? "error" : "success"}>
            {session === "unlinked"
              ? "Appointment booked, but it couldn't be linked to the package session (it may already be booked). Link it from the patient's Packages tab."
              : session === "linked"
                ? "Appointment booked and linked to the package session."
                : "Appointment booked."}
          </FormMessage>
        </div>
      )}
      {patient?.alert_note && <AlertNote patientId={patient.id} note={patient.alert_note} canEdit={can(ctx, "patients", "edit")} />}
      {dues > 0 && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] bg-status-no-show-tint px-4 py-2.5 text-sm text-crimson">
          <span>
            <strong className="tabular-nums">{formatINR(dues)}</strong> outstanding from earlier invoices. Collect it at check-in.
          </span>
          <Link href={`/patients/${patient!.id}?tab=billing`} className={buttonClass("secondary", "sm")}>
            View dues
          </Link>
        </div>
      )}
      {a.needs_approval && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] bg-status-scheduled-tint px-4 py-2.5 text-sm text-status-scheduled">
          <span>This entry is for a time that had already passed and needs a manager&apos;s approval.</span>
          {can(ctx, "appointments", "approve") && (
            <form action={approveAppointment.bind(null, a.id)}>
              <button type="submit" className={buttonClass("secondary", "sm")}>
                Approve
              </button>
            </form>
          )}
        </div>
      )}

      {journey.length > 0 && status !== "cancelled" && (
        <Card className="mb-6 p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Patient journey (SOP 3.1)</p>
          <JourneyStepper steps={journey} />
        </Card>
      )}

      <Card className="mb-6 p-5 md:p-6">
        <div className="flex flex-wrap items-start gap-5">
          <Avatar name={patient?.full_name ?? a.guest_name ?? "Guest"} className="size-14 text-lg" />
          <div className="min-w-0 flex-1">
            <p className="eyebrow">
              {APPOINTMENT_TYPES[a.type as AppointmentType].label} · {branch.name}
            </p>
            <h1 className="font-display text-[26px] leading-tight text-text">
              {patient ? (
                <Link href={`/patients/${patient.id}`} className="hover:text-primary">
                  {patient.full_name}
                </Link>
              ) : (
                <>{a.guest_name} <span className="text-base text-text-muted">(enquiry, not registered)</span></>
              )}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-muted">
              <span className="rounded-full bg-primary-tint px-2.5 py-0.5 font-mono text-xs font-semibold text-peacock-deep" title="Booking reference (the number given to the patient)">
                {a.ref}
              </span>
              {patient && <span className="rounded-full bg-surface-sunken px-2.5 py-0.5 font-mono text-xs text-text" title="Patient number">{patient.code}</span>}
              <span className="tabular-nums">{formatPhone(patient?.phone ?? a.guest_phone)}</span>
              {a.source === "website" && <Badge tone="info">Booked on website</Badge>}
              {a.source === "portal" && <Badge tone="info">Booked in patient portal</Badge>}
              {patient && ["scheduled", "confirmed"].includes(status) && new Date(a.starts_at).getTime() > Date.now() && can(ctx, "appointments", "edit") && <RescheduleLinkButton appointmentId={a.id} />}
              {pkgSession && pkgInst && (
                <Badge tone="gold">
                  {pkgInst.name} · session {pkgSession.seq} of {pkgInst.total_sessions}
                </Badge>
              )}
            </div>
          </div>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold"
            style={{ background: st.tint === "transparent" ? "var(--color-surface-sunken)" : st.tint, color: st.color }}
          >
            <span className="size-2 rounded-full" style={{ background: st.color }} />
            {st.label}
          </span>
        </div>

        <dl className="mt-6 grid gap-4 border-t border-border pt-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex gap-2">
            <CalendarDays className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
            <div>
              <dt className="text-xs text-text-muted">Date</dt>
              <dd className="font-semibold">{new Date(`${s.date}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</dd>
            </div>
          </div>
          <div className="flex gap-2">
            <Clock className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
            <div>
              <dt className="text-xs text-text-muted">Time</dt>
              <dd className="font-semibold tabular-nums">
                {minutesLabel(s.minutes)} – {minutesLabel(e.date === s.date ? e.minutes : 1440)} <span className="font-normal text-text-muted">({duration} min)</span>
              </dd>
            </div>
          </div>
          <div className="flex gap-2">
            <Stethoscope className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
            <div>
              <dt className="text-xs text-text-muted">Doctor</dt>
              <dd className="font-semibold">{(a.staff as { full_name: string } | null)?.full_name ?? "Any available"}</dd>
            </div>
          </div>
          <div className="flex gap-2">
            <DoorOpen className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
            <div>
              <dt className="text-xs text-text-muted">Room</dt>
              <dd className="font-semibold">{(a.rooms as { name: string } | null)?.name ?? "—"}</dd>
            </div>
          </div>
        </dl>

        {services.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {services.map((sv, i) => (
              <Badge key={i} tone="info">
                {sv.services?.name} · {sv.duration_minutes} min
              </Badge>
            ))}
          </div>
        )}
        {a.notes && <p className="mt-4 rounded-[var(--radius-control)] bg-surface-sunken px-3 py-2 text-sm">{a.notes}</p>}
        {a.cancellation_reason && <p className="mt-3 text-sm text-destructive">Cancelled: {a.cancellation_reason}</p>}
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Actions" />
          <div className="p-5">
            {can(ctx, "appointments", "edit") ? (
              <AppointmentActions
                id={a.id}
                status={status as Parameters<typeof AppointmentActions>[0]["status"]}
                branchId={branch.id}
                today={zonedToday(tz)}
                durationMinutes={duration}
                staffId={a.staff_id}
                roomId={a.room_id}
                providers={providers.map((p) => ({ id: p.id, name: p.name }))}
                rooms={(rooms ?? []).map((r) => ({ id: r.id, name: r.name }))}
                canManual={can(ctx, "appointments", "manual_slot")}
              />
            ) : (
              <p className="text-sm text-text-muted">You can view this appointment but not change it.</p>
            )}
            {((visitTasks ?? []).length > 0 || (patient && can(ctx, "tasks", "create"))) && (
              <div className="mt-5 border-t border-border pt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Tasks</p>
                {(visitTasks ?? []).map((tk) => (
                  <Link key={tk.id} href={`/tasks/${tk.id}`} className="mb-1 flex items-center justify-between gap-3 text-sm hover:underline">
                    <span>
                      {tk.priority === "urgent" && <span className="mr-1 font-semibold text-destructive">Urgent</span>}
                      {tk.title}
                    </span>
                    <span className="shrink-0 text-xs text-text-muted">
                      {(tk.assignee as { full_name: string } | null)?.full_name ?? tk.assigned_role} · {tk.status.replace("_", " ")}
                    </span>
                  </Link>
                ))}
                {patient && can(ctx, "tasks", "create") && (
                  <div className="mt-2">
                    <AssignTask branchId={branch.id} patientId={patient.id} staff={(staffRows ?? []).map((s) => ({ id: s.id, name: s.full_name, role: s.role_key }))} appointmentId={a.id} />
                  </div>
                )}
              </div>
            )}
            {patient && can(ctx, "clinical", "view") && (
              <div className="mt-5 border-t border-border pt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Clinical</p>
                <Link href={`/appointments/${a.id}/consult`} className={buttonClass(can(ctx, "clinical", "create") ? "primary" : "secondary", "sm")}>
                  {can(ctx, "clinical", "create") ? "Consultation & Rx" : "View consultation"}
                </Link>
              </div>
            )}
            {patient && (can(ctx, "clinical", "view") || can(ctx, "clinical", "treat")) && (
              <div className="mt-5 border-t border-border pt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Treatment record (SOP 4.4)</p>
                {(txRecords ?? []).map((r) => (
                  <p key={r.id} className="mb-1 text-sm">
                    <span className="font-semibold">{r.procedure_name}</span>
                    <span className="text-text-muted">
                      {" "}
                      · {r.performer_name} ({r.performer_role}) · {formatDateTime(r.performed_at)}
                      {r.follow_up_date ? ` · follow-up ${formatDate(r.follow_up_date)}` : ""}
                    </span>
                  </p>
                ))}
                {can(ctx, "clinical", "treat") && status !== "cancelled" && (
                  <Link href={`/treatments/new?appointment=${a.id}`} className={buttonClass(txRecords?.length ? "secondary" : "primary", "sm", "mt-1")}>
                    {txRecords?.length ? "Record another treatment" : "Record treatment"}
                  </Link>
                )}
                {a.type === "procedure" && !txRecords?.length && (
                  <p className="mt-2 text-xs text-text-muted">A procedure visit can only be completed after its treatment record is saved.</p>
                )}
              </div>
            )}
            {patient && status === "completed" && can(ctx, "patients", "edit") && (
              <div className="mt-5 border-t border-border pt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Feedback (SOP 6.1)</p>
                {fb ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-sm">
                      Recorded: {fb.rating}/5{fb.review_requested_at ? " · Google review requested" : ""}
                    </p>
                    {review.url && !fb.review_requested_at && fb.rating >= review.minRating && <ReviewPrompt feedbackId={fb.id} url={review.url} />}
                  </div>
                ) : (
                  <FeedbackForm branchId={branch.id} patientId={patient.id} appointmentId={a.id} review={review} />
                )}
              </div>
            )}
            {seeBilling && (
              <div className="mt-5 border-t border-border pt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Billing</p>
                {(visitInvoices ?? []).map((iv) => (
                  <Link key={iv.id} href={`/billing/${iv.id}`} className="mb-1 flex items-center justify-between text-sm hover:underline">
                    <span className="font-mono text-xs text-peacock-deep">{iv.number}</span>
                    <span className="tabular-nums">
                      {formatINR(iv.total_paise)} · {INVOICE_STATUSES[iv.status as InvoiceStatus].label}
                    </span>
                  </Link>
                ))}
                {can(ctx, "billing", "create") && status !== "cancelled" && (
                  <Link href={`/billing/new?appointment=${a.id}`} className={buttonClass(visitInvoices?.length ? "secondary" : "primary", "sm", "mt-2")}>
                    {visitInvoices?.length ? "Another invoice for this visit" : "Bill this visit"}
                  </Link>
                )}
              </div>
            )}
            {!patient && (
              <p className="mt-4 text-xs text-text-muted">
                To confirm this enquiry, register the person under{" "}
                <Link href="/patients/new" className="text-primary hover:underline">
                  Patients
                </Link>{" "}
                and book a confirmed appointment for them; then cancel this hold.
              </p>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="History" />
          <ol className="flex flex-col gap-3 p-5 text-sm">
            {(history ?? []).map((h) => {
              const to = APPOINTMENT_STATUSES[h.to_status as AppointmentStatus];
              return (
                <li key={h.id} className="flex gap-3">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: to?.color ?? "var(--color-clay)" }} />
                  <div>
                    <p>
                      <span className="font-semibold">{h.from_status ? to?.label ?? h.to_status : `Booked as ${to?.label ?? h.to_status}`}</span>
                      {" · "}
                      {(h.staff_profiles as { full_name: string } | null)?.full_name ?? (h.to_status !== "no_show" && (a.source === "portal" || a.source === "website") ? "the patient (online)" : "automatic")}
                    </p>
                    <p className="text-xs text-text-muted">{formatDateTime(h.at)}</p>
                    {h.note && <p className="text-xs text-text-muted">“{h.note}”</p>}
                  </div>
                </li>
              );
            })}
            <li className="text-xs text-text-muted">
              {(a.booker as { full_name: string } | null)?.full_name ? `Booked by ${(a.booker as { full_name: string }).full_name} via ${a.source.replace("_", "-")}` : a.source === "portal" ? "Booked by the patient in the portal" : a.source === "website" ? "Booked by the patient on the website" : `Booked via ${a.source.replace("_", "-")}`}
            </li>
          </ol>
        </Card>
      </div>
    </div>
  );
}
