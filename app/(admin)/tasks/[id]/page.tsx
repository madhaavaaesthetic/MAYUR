import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { TASK_KINDS, TASK_ROLES, TASK_STATUSES, type TaskDetails, type TaskKind, type TaskReport, type TaskStatus } from "@/config/tasks";
import { can, requireStaff } from "@/lib/auth/staff";
import { describeConsultation, type FieldSpec, type RxItem } from "@/lib/clinical";
import { createClient } from "@/lib/supabase/server";
import { ageFrom, formatDate, formatDateTime, formatPhone } from "@/lib/utils";
import { TaskWork } from "./task-work";
import { staffAtBranch } from "@/lib/branch-staff";

export const metadata: Metadata = { title: "Task" };

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff();
  const { id } = await params;
  const supabase = await createClient();
  const { data: t } = await supabase
    .from("care_tasks")
    .select(
      "*, patients(id, full_name, code, gender, date_of_birth, phone, alert_note), assignee:staff_profiles!care_tasks_assigned_staff_id_fkey(full_name), creator:staff_profiles!care_tasks_created_by_fkey(full_name), completer:staff_profiles!care_tasks_completed_by_fkey(full_name), appointments(id, ref, starts_at, branches(timezone)), prescriptions(items, notes), package_instance_sessions(seq, name, package_instances(name, total_sessions))",
    )
    .eq("id", id)
    .maybeSingle();
  if (!t) notFound();

  const patient = t.patients as { id: string; full_name: string; code: string; gender: string | null; date_of_birth: string | null; phone: string | null; alert_note: string | null } | null;
  const details = (t.details ?? {}) as TaskDetails;
  const plannedIds = (details.products ?? []).map((p) => p.product_id);
  const { data: plannedRows } = plannedIds.length ? await supabase.from("products").select("id, name, unit").in("id", plannedIds) : { data: [] };
  const planned = (details.products ?? []).map((p) => {
    const row = (plannedRows ?? []).find((r) => r.id === p.product_id);
    return { name: row?.name ?? "Product", qty: p.qty, unit: row?.unit ?? "" };
  });
  const report = t.report as TaskReport | null;
  const st = TASK_STATUSES[t.status as TaskStatus];
  const assignee = (t.assignee as { full_name: string } | null)?.full_name ?? (t.assigned_role ? TASK_ROLES[t.assigned_role as keyof typeof TASK_ROLES] ?? t.assigned_role : "—");
  const canWork =
    (t.status === "open" || t.status === "in_progress") &&
    (t.assigned_staff_id === ctx.staff.id || (!t.assigned_staff_id && t.assigned_role === ctx.staff.roleKey) || ctx.isSuperAdmin);
  const canManage = (t.status === "open" || t.status === "in_progress") && (t.created_by === ctx.staff.id || can(ctx, "appointments", "edit"));

  // Clinical context for the person doing the work (RLS hides it from roles without clinical.view).
  const [{ data: consult }, { data: pastReports }, { data: bodyParts }, { data: staff }] = await Promise.all([
    patient
      ? supabase
          .from("consultations")
          .select("created_at, chief_complaint, diagnosis, advice, data, consultation_templates(schema), doctor:staff_profiles!consultations_doctor_id_fkey(full_name)")
          .eq("patient_id", patient.id)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    patient
      ? supabase
          .from("care_tasks")
          .select("id, title, completed_at, report, completer:staff_profiles!care_tasks_completed_by_fkey(full_name)")
          .eq("patient_id", patient.id)
          .eq("status", "done")
          .neq("id", t.id)
          .order("completed_at", { ascending: false })
          .limit(3)
      : Promise.resolve({ data: [] }),
    supabase.from("body_parts").select("id, name, parent_id").eq("is_active", true).order("sort"),
    staffAtBranch(t.branch_id).then((data) => ({ data })),
  ]);
  const partName = new Map((bodyParts ?? []).map((b) => [b.id, b.name]));
  const appt = t.appointments as { id: string; ref: string; starts_at: string; branches: { timezone: string } | null } | null;
  const rx = t.prescriptions as { items: RxItem[]; notes: string | null } | null;
  const session = t.package_instance_sessions as { seq: number; name: string; package_instances: { name: string; total_sessions: number } | null } | null;
  const age = patient ? ageFrom(patient.date_of_birth) : null;

  return (
    <div className="mx-auto grid max-w-6xl gap-5 lg:grid-cols-[3fr_2fr]">
      <div className="flex flex-col gap-5">
        <Card className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="eyebrow">{TASK_KINDS[t.kind as TaskKind]?.label ?? t.kind}</p>
              <h1 className="font-display text-2xl text-text">{t.title}</h1>
              <p className="mt-1 text-sm text-text-muted">
                For {assignee} · from {(t.creator as { full_name: string } | null)?.full_name ?? "—"} · {formatDateTime(t.created_at)}
                {t.due_at ? ` · due ${formatDateTime(t.due_at)}` : ""}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {t.priority === "urgent" && <Badge tone="danger">Urgent</Badge>}
              <Badge tone={st.tone}>{st.label}</Badge>
            </div>
          </div>
          {t.instructions && <p className="mt-4 whitespace-pre-line rounded-[var(--radius-control)] bg-primary-tint px-4 py-3 text-sm text-text">{t.instructions}</p>}
          {planned.length > 0 && (
            <div className="mt-4">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-muted">Products to use (chosen by the doctor)</p>
              <ul className="text-sm">
                {planned.map((p, i) => (
                  <li key={i} className="flex justify-between gap-3 border-b border-border/60 py-0.5">
                    <span>{p.name}</span>
                    <span className="font-semibold">
                      {p.qty} {p.unit}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {!!(details.steps?.length || details.parameters?.length) && (
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {details.steps?.length ? (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-muted">Steps</p>
                  <ol className="list-decimal pl-5 text-sm">{details.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
                </div>
              ) : null}
              {details.parameters?.length ? (
                <div>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-muted">Settings</p>
                  <dl className="text-sm">
                    {details.parameters.map((p, i) => (
                      <div key={i} className="flex justify-between gap-3 border-b border-border/60 py-0.5">
                        <dt className="text-text-muted">{p.label}</dt>
                        <dd className="font-semibold">{p.value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : null}
            </div>
          )}
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {appt && (
              <Link href={`/appointments/${appt.id}`} className="text-peacock hover:underline">
                Appointment {appt.ref} · {new Date(appt.starts_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: appt.branches?.timezone ?? "Asia/Kolkata" })}
              </Link>
            )}
            {session?.package_instances && (
              <span className="text-text-muted">
                {session.package_instances.name} · session {session.seq} of {session.package_instances.total_sessions}
              </span>
            )}
            {t.consultation_id && appt && (
              <Link href={`/appointments/${appt.id}/consult`} className="text-peacock hover:underline">
                Doctor&apos;s consultation
              </Link>
            )}
          </div>
          {rx && (
            <div className="mt-4">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-muted">Prescription to dispense</p>
              <ul className="text-sm">
                {rx.items.map((i, n) => (
                  <li key={n} className="border-b border-border/60 py-1">
                    <b>{i.drug}</b> {i.strength} — {[i.dose, i.frequency, i.duration].filter(Boolean).join(" · ")}
                    {i.instructions ? ` (${i.instructions})` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {t.status === "cancelled" && <p className="mt-4 text-sm text-destructive">Cancelled: {t.cancel_reason}</p>}
        </Card>

        {report && (
          <Card>
            <CardHeader eyebrow={`Report by ${(t.completer as { full_name: string } | null)?.full_name ?? "—"} · ${t.completed_at ? formatDateTime(t.completed_at) : ""}`} title={report.outcome || "Work done"} />
            <div className="flex flex-col gap-3 p-5 text-sm">
              {report.steps_done?.length ? <p><span className="text-text-muted">Steps done: </span>{report.steps_done.join(" · ")}</p> : null}
              {report.parameters?.length ? (
                <p>
                  <span className="text-text-muted">Settings used: </span>
                  {report.parameters.map((p) => `${p.label} ${p.value}`).join(" · ")}
                </p>
              ) : null}
              {report.body_part_ids?.length ? <p><span className="text-text-muted">Areas: </span>{report.body_part_ids.map((b) => partName.get(b)).filter(Boolean).join(", ")}</p> : null}
              {report.consumables ? <p><span className="text-text-muted">Products / consumables: </span>{report.consumables}</p> : null}
              {report.notes ? <p className="whitespace-pre-line">{report.notes}</p> : null}
              {report.complications ? <p className="text-destructive">Complications: {report.complications}</p> : null}
            </div>
          </Card>
        )}

        {(canWork || canManage) && (
          <TaskWork
            kind={t.kind}
            taskId={t.id}
            status={t.status as TaskStatus}
            canWork={canWork}
            canManage={canManage}
            plannedSteps={details.steps ?? []}
            plannedParams={details.parameters ?? []}
            bodyParts={(bodyParts ?? []).map((b) => ({ id: b.id, name: b.name, parentId: b.parent_id }))}
            staff={(staff ?? []).map((s) => ({ id: s.id, name: s.full_name, role: s.role_key }))}
          />
        )}
      </div>

      <div className="flex flex-col gap-5">
        {patient && (
          <Card>
            <CardHeader eyebrow="Patient" title={<Link href={`/patients/${patient.id}`} className="hover:underline">{patient.full_name}</Link>} />
            <div className="flex flex-col gap-1 p-5 text-sm">
              <p className="font-mono text-xs text-text-muted">{patient.code}</p>
              <p className="text-text-muted">
                {[age !== null ? `${age} years` : null, patient.gender, formatPhone(patient.phone)].filter(Boolean).join(" · ")}
              </p>
              {patient.alert_note && <p className="mt-2 rounded-[var(--radius-control)] bg-status-scheduled-tint px-3 py-2 font-semibold text-status-scheduled">⚠ {patient.alert_note}</p>}
            </div>
          </Card>
        )}
        {consult && (
          <Card>
            <CardHeader
              eyebrow={`Latest consultation · ${formatDate(consult.created_at)}${(consult.doctor as { full_name: string } | null)?.full_name ? ` · ${(consult.doctor as { full_name: string }).full_name}` : ""}`}
              title={consult.diagnosis.length ? consult.diagnosis.join(", ") : consult.chief_complaint || "Consultation"}
            />
            <dl className="flex flex-col gap-1.5 p-5 text-sm">
              {describeConsultation(((consult.consultation_templates as { schema: FieldSpec[] } | null)?.schema ?? []) as FieldSpec[], consult.data as Record<string, unknown>).map((r) => (
                <div key={r.label}>
                  <dt className="text-xs text-text-muted">{r.label}</dt>
                  <dd>{r.value}</dd>
                </div>
              ))}
              {consult.advice && (
                <div>
                  <dt className="text-xs text-text-muted">Advice</dt>
                  <dd className="whitespace-pre-line">{consult.advice}</dd>
                </div>
              )}
            </dl>
          </Card>
        )}
        {pastReports && pastReports.length > 0 && (
          <Card>
            <CardHeader title="Earlier procedure reports" />
            <ul className="divide-y divide-border text-sm">
              {pastReports.map((r) => {
                const rep = r.report as TaskReport | null;
                return (
                  <li key={r.id} className="px-5 py-3">
                    <Link href={`/tasks/${r.id}`} className="font-semibold text-text hover:underline">
                      {r.title}
                    </Link>
                    <p className="text-xs text-text-muted">
                      {r.completed_at ? formatDate(r.completed_at) : ""} · {(r.completer as { full_name: string } | null)?.full_name ?? ""}
                    </p>
                    {rep?.parameters?.length ? <p className="text-xs">{rep.parameters.map((p) => `${p.label} ${p.value}`).join(" · ")}</p> : null}
                    {rep?.complications ? <p className="text-xs text-destructive">{rep.complications}</p> : null}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
