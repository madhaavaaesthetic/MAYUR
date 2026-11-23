import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { zonedToday } from "@/lib/time";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { reviewSettings } from "@/lib/settings";
import { COMPLAINT_CATEGORIES, COMPLAINT_STEPS, INCIDENT_KINDS } from "@/config/quality-labels";
import { ComplaintForm, ComplaintNext, IncidentActions, IncidentForm, ObservationActions, ReviewSettingsForm, StartAuditButton } from "./widgets";

export const metadata: Metadata = { title: "Quality" };

const TABS = [
  { key: "complaints", label: "Complaints" },
  { key: "incidents", label: "Incidents" },
  { key: "feedback", label: "Feedback" },
  { key: "audits", label: "Audits & actions" },
] as const;

/** SOP quality: complaint register (8 steps), incident reports, feedback, internal audits and corrective actions. */
export default async function QualityPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const ctx = await requirePermission("operations", "view");
  const { tab = "complaints" } = await searchParams;
  const current = TABS.find((t) => t.key === tab) ?? TABS[0];
  const branch = ctx.activeBranch ?? ctx.branches.find((b) => b.id === ctx.staff.homeBranchId) ?? ctx.branches[0];
  if (!branch) return <EmptyState title="No branch" />;
  const supabase = await createClient();
  const manager = can(ctx, "operations", "approve");
  const [{ data: patients }, { data: machines }, { data: staff }] = await Promise.all([
    supabase.from("patients").select("id, full_name, code, phone").eq("is_active", true).order("updated_at", { ascending: false }).limit(300),
    supabase.from("equipment").select("id, name").eq("branch_id", branch.id).eq("is_active", true).order("name"),
    supabase.from("staff_profiles").select("id, full_name").eq("is_active", true).order("full_name"),
  ]);
  const patientOpts = (patients ?? []).map((p) => ({ id: p.id, name: `${p.full_name} (${p.code})`, fullName: p.full_name, phone: p.phone }));

  return (
    <>
      <PageHeader eyebrow={`Quality · ${branch.name}`} title="Complaints, incidents & audits" />
      <nav className="mb-5 flex flex-wrap gap-x-1 border-b border-border" aria-label="Quality">
        {TABS.map((t) => (
          <Link key={t.key} href={`/quality?tab=${t.key}`} className={cn("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold", current.key === t.key ? "border-primary text-text" : "border-transparent text-text-muted hover:text-text")}>
            {t.label}
          </Link>
        ))}
      </nav>

      {current.key === "complaints" && <ComplaintsTab branchId={branch.id} patients={patientOpts} manager={manager} canClinical={can(ctx, "clinical", "create")} canCommunicate={manager || can(ctx, "patients", "edit")} />}
      {current.key === "incidents" && <IncidentsTab branchId={branch.id} patients={patientOpts} machines={(machines ?? []).map((m) => ({ id: m.id, name: m.name }))} manager={manager} canReview={can(ctx, "clinical", "create") || manager} />}
      {current.key === "feedback" && <FeedbackTab branchId={branch.id} canSettings={can(ctx, "settings", "edit")} />}
      {current.key === "audits" && <AuditsTab branchId={branch.id} manager={manager} canRun={can(ctx, "audits", "create")} me={ctx.staff.id} staff={(staff ?? []).map((s) => ({ id: s.id, name: s.full_name }))} />}
    </>
  );
}

async function ComplaintsTab({ branchId, patients, manager, canClinical, canCommunicate }: { branchId: string; patients: { id: string; name: string }[]; manager: boolean; canClinical: boolean; canCommunicate: boolean }) {
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("complaints")
    .select("id, complainant_name, channel, category, is_clinical, description, status, clinical_review, investigation, resolution, patient_communication, created_at, registrar:staff_profiles!complaints_registered_by_fkey(full_name)")
    .eq("branch_id", branchId)
    .order("created_at", { ascending: false })
    .limit(60);
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
      <Card className="self-start">
        <CardHeader title="Register a complaint" eyebrow="SOP 8.3 · clinical complaints are referred to a doctor" />
        <div className="p-5">
          <ComplaintForm branchId={branchId} patients={patients} />
        </div>
      </Card>
      <Card>
        <CardHeader title="Complaint register" />
        <ul className="divide-y divide-border">
          {(rows ?? []).map((c) => {
            const stepIdx = COMPLAINT_STEPS.findIndex((s) => s.key === c.status);
            return (
              <li key={c.id} className="px-5 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={c.status === "closed" ? "success" : "warning"}>{COMPLAINT_STEPS[stepIdx]?.label ?? c.status}</Badge>
                  <span className="font-semibold">{c.complainant_name}</span>
                  <span className="text-text-muted">
                    · {COMPLAINT_CATEGORIES[c.category] ?? c.category}
                    {c.is_clinical ? " · doctor's review" : ""} · {formatDateTime(c.created_at)}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-wrap">{c.description}</p>
                <dl className="mt-1 text-xs text-text-muted">
                  {c.clinical_review && <dd>Doctor: {c.clinical_review}</dd>}
                  {c.investigation && <dd>Investigation: {c.investigation}</dd>}
                  {c.resolution && <dd>Resolution: {c.resolution}</dd>}
                  {c.patient_communication && <dd>Told patient: {c.patient_communication}</dd>}
                  <dd>Registered by {(c.registrar as { full_name: string } | null)?.full_name}</dd>
                </dl>
                <ComplaintNext id={c.id} status={c.status} isClinical={c.is_clinical} hasReview={!!c.clinical_review} canClinical={canClinical} canManage={manager} canCommunicate={canCommunicate} />
              </li>
            );
          })}
          {!rows?.length && <li className="px-5 py-4 text-sm text-text-muted">No complaints registered.</li>}
        </ul>
      </Card>
    </div>
  );
}

async function IncidentsTab({ branchId, patients, machines, manager, canReview }: { branchId: string; patients: { id: string; name: string }[]; machines: { id: string; name: string }[]; manager: boolean; canReview: boolean }) {
  const supabase = await createClient();
  const { data: rows } = await supabase
    .from("incidents")
    .select("id, kind, severity, occurred_at, description, immediate_action, doctor_informed, status, clinical_review, root_cause, preventive_action, patients(full_name), reporter:staff_profiles!incidents_reported_by_fkey(full_name)")
    .eq("branch_id", branchId)
    .order("occurred_at", { ascending: false })
    .limit(60);
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.3fr]">
      <Card className="self-start">
        <CardHeader title="Report an incident" eyebrow="SOP 5.5 · every incident documented and reviewed" />
        <div className="p-5">
          <IncidentForm branchId={branchId} patients={patients} machines={machines} />
        </div>
      </Card>
      <Card>
        <CardHeader title="Incident register" />
        <ul className="divide-y divide-border">
          {(rows ?? []).map((r) => (
            <li key={r.id} className="px-5 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={r.status === "closed" ? "success" : r.severity === "severe" ? "danger" : "warning"}>{r.status.replace("_", " ")}</Badge>
                <span className="font-semibold">{INCIDENT_KINDS[r.kind as keyof typeof INCIDENT_KINDS] ?? r.kind}</span>
                <span className="text-text-muted">
                  · {r.severity} · {formatDateTime(r.occurred_at)}
                  {(r.patients as { full_name: string } | null)?.full_name ? ` · ${(r.patients as { full_name: string }).full_name}` : ""}
                </span>
              </div>
              <p className="mt-1 whitespace-pre-wrap">{r.description}</p>
              <dl className="mt-1 text-xs text-text-muted">
                <dd>Immediate action: {r.immediate_action}{r.doctor_informed ? " · doctor informed" : ""}</dd>
                {r.clinical_review && <dd>Review: {r.clinical_review}</dd>}
                {r.root_cause && <dd>Root cause: {r.root_cause} · Prevention: {r.preventive_action}</dd>}
                <dd>Reported by {(r.reporter as { full_name: string } | null)?.full_name}</dd>
              </dl>
              <IncidentActions id={r.id} status={r.status} canReview={canReview && !r.clinical_review} canClose={manager} />
            </li>
          ))}
          {!rows?.length && <li className="px-5 py-4 text-sm text-text-muted">No incidents recorded.</li>}
        </ul>
      </Card>
    </div>
  );
}

async function FeedbackTab({ branchId, canSettings }: { branchId: string; canSettings: boolean }) {
  const supabase = await createClient();
  const [{ data: rows }, review] = await Promise.all([
    supabase
      .from("patient_feedback")
      .select(
        "id, rating, staff_rating, hygiene_rating, wait_rating, would_recommend, comments, created_at, review_requested_at, patients(full_name), appointments(staff:staff_profiles!appointments_staff_id_fkey(full_name), appointment_services(services(name)))",
      )
      .eq("branch_id", branchId)
      .order("created_at", { ascending: false })
      .limit(500),
    reviewSettings(branchId),
  ]);
  const list = rows ?? [];
  const avg = (k: "rating" | "staff_rating" | "hygiene_rating" | "wait_rating") => {
    const v = list.map((r) => r[k]).filter((x): x is number => typeof x === "number");
    return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : "—";
  };
  // PRD §6.13 analytics: by doctor / provider, by service, by month.
  type Appt = { staff: { full_name: string } | null; appointment_services: { services: { name: string } | null }[] } | null;
  const groupAvg = (keyOf: (r: (typeof list)[number]) => string[]) => {
    const m = new Map<string, { n: number; sum: number }>();
    for (const r of list)
      for (const k of keyOf(r)) {
        const g = m.get(k) ?? { n: 0, sum: 0 };
        g.n += 1;
        g.sum += r.rating;
        m.set(k, g);
      }
    return [...m.entries()].map(([k, g]) => ({ k, n: g.n, avg: g.sum / g.n })).sort((x, y) => y.n - x.n).slice(0, 12);
  };
  const byDoctor = groupAvg((r) => [(r.appointments as Appt)?.staff?.full_name ?? "Not linked to a visit"]);
  const byService = groupAvg((r) => ((r.appointments as Appt)?.appointment_services ?? []).map((x) => x.services?.name).filter((x): x is string => !!x));
  const byMonth = groupAvg((r) => [r.created_at.slice(0, 7)]).sort((x, y) => y.k.localeCompare(x.k));
  const high = list.filter((r) => r.rating >= review.minRating);
  const asked = high.filter((r) => r.review_requested_at).length;
  return (
    <>
      <div className="mb-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Overall", avg("rating")],
          ["Staff", avg("staff_rating")],
          ["Cleanliness", avg("hygiene_rating")],
          ["Waiting time", avg("wait_rating")],
          ["Would recommend", list.length ? `${Math.round((100 * list.filter((r) => r.would_recommend).length) / list.length)}%` : "—"],
          ["Reviews asked", high.length ? `${asked} of ${high.length}` : "—"],
        ].map(([k, v]) => (
          <Card key={k} className="p-4">
            <p className="text-xs text-text-muted">{k}</p>
            <p className="mt-1 font-figure text-2xl text-peacock">{v}</p>
          </Card>
        ))}
      </div>
      <div className="mb-5 grid gap-5 lg:grid-cols-3">
        {[
          { title: "By doctor / provider", rows: byDoctor },
          { title: "By service", rows: byService },
          { title: "By month", rows: byMonth },
        ].map((g) => (
          <Card key={g.title}>
            <CardHeader title={g.title} />
            <ul className="divide-y divide-border text-sm">
              {g.rows.map((x) => (
                <li key={x.k} className="flex items-center justify-between gap-3 px-5 py-2">
                  <span className="truncate">{x.k}</span>
                  <span className={cn("tabular-nums font-semibold", x.avg < 3 ? "text-destructive" : "text-text")}>
                    {x.avg.toFixed(1)} <span className="font-normal text-text-muted">· {x.n}</span>
                  </span>
                </li>
              ))}
              {!g.rows.length && <li className="px-5 py-3 text-text-muted">No feedback yet.</li>}
            </ul>
          </Card>
        ))}
      </div>
      {canSettings && (
        <Card className="mb-5">
          <CardHeader title="Google review prompt" eyebrow="After a high score, staff are shown this link to share with the patient" />
          <div className="p-5">
            <ReviewSettingsForm branchId={branchId} url={review.url ?? ""} minRating={review.minRating} />
          </div>
        </Card>
      )}
      <Card>
        <CardHeader title={`${list.length} responses`} eyebrow="Collected at the front desk after the visit (Record patient feedback on the appointment). Scores of 2 or less alert the Center Head." />
        <ul className="divide-y divide-border">
          {list.slice(0, 100).map((r) => (
            <li key={r.id} className="px-5 py-3 text-sm">
              <span className={cn("font-semibold", r.rating <= 2 ? "text-destructive" : "text-text")}>{r.rating}/5</span> · {(r.patients as { full_name: string } | null)?.full_name} · {formatDate(r.created_at)}
              {(r.appointments as Appt)?.staff?.full_name ? ` · ${(r.appointments as Appt)!.staff!.full_name}` : ""}
              {r.review_requested_at && <Badge tone="success" className="ml-2">Review asked</Badge>}
              {r.comments && <p className="mt-1 text-text-muted">{r.comments}</p>}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

async function AuditsTab({ branchId, manager, canRun, me, staff }: { branchId: string; manager: boolean; canRun: boolean; me: string; staff: { id: string; name: string }[] }) {
  const supabase = await createClient();
  const today = zonedToday("Asia/Kolkata");
  const [{ data: schedule }, { data: audits }, { data: obs }] = await Promise.all([
    supabase.from("audit_schedule").select("template_id, title, frequency, responsible, last_done, next_due").eq("branch_id", branchId),
    supabase.from("audits").select("id, kind, audit_date, status, score_pct, audit_templates(title), staff_profiles(full_name)").eq("branch_id", branchId).order("created_at", { ascending: false }).limit(20),
    supabase
      .from("audit_observations")
      .select("id, area, observation, status, corrective_action, target_date, completion_note, responsible_id, owner:staff_profiles!audit_observations_responsible_id_fkey(full_name)")
      .eq("branch_id", branchId)
      .neq("status", "closed")
      .order("created_at", { ascending: false }),
  ]);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Audit schedule" eyebrow="SOP 14.3" />
        <ul className="divide-y divide-border">
          {(schedule ?? []).map((s) => {
            const due = !s.last_done || (s.next_due && s.next_due <= today);
            return (
              <li key={s.template_id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{s.title}</span>
                  <span className="block text-xs text-text-muted">
                    {s.frequency} · {s.responsible} · {s.last_done ? `last ${formatDate(s.last_done)}` : "never done"}
                  </span>
                </span>
                {due ? <Badge tone="warning">Due</Badge> : <Badge tone="success">Up to date</Badge>}
                {canRun && <StartAuditButton branchId={branchId} templateId={s.template_id!} label="Start" />}
              </li>
            );
          })}
        </ul>
        <div className="border-t border-border px-5 py-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Recent audits</p>
          {(audits ?? []).map((a) => (
            <Link key={a.id} href={`/quality/audits/${a.id}`} className="flex justify-between py-1 text-sm hover:underline">
              <span>
                {(a.audit_templates as { title: string } | null)?.title} · {formatDate(a.audit_date)}
              </span>
              <span className="text-text-muted">{a.status === "completed" ? `${a.score_pct ?? "—"}%` : "in progress"}</span>
            </Link>
          ))}
        </div>
      </Card>
      <Card>
        <CardHeader title="Observations & corrective actions" eyebrow="Record → assign → action → target date → verify → close (SOP 14.2)" />
        <ul className="divide-y divide-border">
          {(obs ?? []).map((o) => (
            <li key={o.id} className="px-5 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={o.status === "open" ? "danger" : o.status === "assigned" ? "warning" : "info"}>{o.status}</Badge>
                <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">{o.area}</span>
              </div>
              <p className="mt-1">{o.observation}</p>
              {o.corrective_action && (
                <p className="text-xs text-text-muted">
                  {o.corrective_action} · {(o.owner as { full_name: string } | null)?.full_name} · by {o.target_date ? formatDate(o.target_date) : "—"}
                  {o.target_date && o.target_date < today && o.status === "assigned" ? " (OVERDUE)" : ""}
                  {o.completion_note ? ` · done: ${o.completion_note}` : ""}
                </p>
              )}
              <ObservationActions id={o.id} status={o.status} isMine={o.responsible_id === me} canManage={manager} staff={staff} />
            </li>
          ))}
          {!obs?.length && <li className="px-5 py-4 text-sm text-text-muted">No open observations.</li>}
        </ul>
      </Card>
    </div>
  );
}
