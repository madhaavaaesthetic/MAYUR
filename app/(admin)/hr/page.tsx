import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { SignatureView } from "@/components/clinical/signature-pad";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { zonedToday } from "@/lib/time";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { AttendanceCard, ConductNoteForm, DecisionButtons, LeaveForm, ManagerSelect, ScheduleEditor, ShiftChangeForm, StaffChecklistControls, TrainingForm, type LeaveBalance } from "./widgets";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "HR & attendance" };

const TRAINING_LABEL: Record<string, string> = { induction: "Induction", sop: "SOP", clinical: "Clinical", equipment: "Equipment", hygiene: "Hygiene", customer_service: "Customer service", other: "Other" };
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : "");
const shiftText = (s: { shift_start: string | null; shift_end: string | null }) => (s.shift_start && s.shift_end ? `${hhmm(s.shift_start)}–${hhmm(s.shift_end)}` : null);

/** Leave balances the signed-in person may see (own; HR / Center Head: their staff), by staff id. */
async function leaveBalances(on?: string): Promise<Map<string, LeaveBalance>> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("leave_balances", on ? { p_on: on } : {});
  return new Map(
    (data ?? []).map((b) => [
      b.staff_id,
      { entitled: Number(b.entitled), taken: b.taken, pending: b.pending, remaining: Number(b.remaining), yearStart: formatDate(b.year_start), yearEnd: formatDate(b.year_end) },
    ]),
  );
}
const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : null);

/** Admin/HR SOP: attendance, leave, shift changes, training register, SOP acknowledgements, joining/exit, conduct, manpower report. */
export default async function HrPage({ searchParams }: { searchParams: Promise<{ tab?: string; month?: string }> }) {
  const ctx = await requirePermission("hr", "view");
  const sp = await searchParams;
  const approver = can(ctx, "hr", "approve");
  const hrEdit = can(ctx, "hr", "edit");
  const tabs = [
    { key: "me", label: "My day", show: true },
    { key: "team", label: "Team & approvals", show: true },
    { key: "training", label: "Training register", show: approver || hrEdit },
    { key: "people", label: "Staff files", show: hrEdit || approver },
    { key: "sop", label: "SOP acknowledgements", show: true },
    { key: "report", label: "Monthly report", show: approver || hrEdit },
  ].filter((t) => t.show);
  const current = tabs.find((t) => t.key === sp.tab) ?? tabs[0]!;
  const branch = ctx.activeBranch ?? ctx.branches.find((b) => b.id === ctx.staff.homeBranchId) ?? ctx.branches[0];
  if (!branch) return <EmptyState title="No branch" />;
  const supabase = await createClient();
  const today = zonedToday("Asia/Kolkata");
  const { data: staffRows } = await supabase.from("staff_profiles").select("id, full_name, role_key, home_branch_id, reports_to, shift_start, shift_end, lunch_batch, roles(label)").eq("is_active", true).order("full_name");
  const staff = (staffRows ?? []).map((s) => ({ id: s.id, name: s.full_name }));

  return (
    <>
      <PageHeader eyebrow={`HR · ${branch.name}`} title="HR & attendance" />
      <nav className="mb-5 flex flex-wrap gap-x-1 border-b border-border" aria-label="HR">
        {tabs.map((t) => (
          <Link key={t.key} href={`/hr?tab=${t.key}`} className={cn("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold", current.key === t.key ? "border-primary text-text" : "border-transparent text-text-muted hover:text-text")}>
            {t.label}
          </Link>
        ))}
      </nav>

      {current.key === "me" && <MyDay staffId={ctx.staff.id} branchId={branch.id} today={today} staff={staff.filter((s) => s.id !== ctx.staff.id)} me={(staffRows ?? []).find((s) => s.id === ctx.staff.id) ?? null} />}
      {current.key === "team" && <Team me={ctx.staff.id} branchId={branch.id} today={today} staffRows={staffRows ?? []} />}
      {current.key === "training" && <Training staff={staff} canRecord={hrEdit} />}
      {current.key === "people" && <People staffRows={staffRows ?? []} staff={staff} canEdit={hrEdit} canSchedule={hrEdit || can(ctx, "staff", "edit")} canNote={approver} />}
      {current.key === "sop" && <SopRegister me={ctx.staff.id} seeAll={approver || hrEdit} />}
      {current.key === "report" && <MonthlyReport month={/^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : today.slice(0, 7)} />}
    </>
  );
}

async function MyDay({ staffId, branchId, today, staff, me }: { staffId: string; branchId: string; today: string; staff: { id: string; name: string }[]; me: StaffRow | null }) {
  const supabase = await createClient();
  const [{ data: att }, { data: leaves }, { data: shifts }, { data: trainings }, balances] = await Promise.all([
    supabase.from("staff_attendance").select("check_in_at, late_minutes, on_break_since, check_out_at").eq("staff_id", staffId).eq("work_date", today).maybeSingle(),
    supabase.from("leave_requests").select("id, from_date, to_date, kind, status, decision_note").eq("staff_id", staffId).order("from_date", { ascending: false }).limit(10),
    supabase.from("shift_change_requests").select("id, work_date, current_shift, requested_shift, status").eq("staff_id", staffId).order("work_date", { ascending: false }).limit(10),
    supabase.from("training_records").select("id, kind, title, trained_on, valid_until, competency").eq("staff_id", staffId).order("trained_on", { ascending: false }).limit(20),
    leaveBalances(),
  ]);
  const myShift = me ? shiftText(me) : null;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Attendance today" />
        <div className="p-5">
          <AttendanceCard branchId={branchId} shift={myShift} lunchBatch={me?.lunch_batch ?? null} state={{ checkedIn: time(att?.check_in_at ?? null), late: att?.late_minutes ?? 0, onBreak: !!att?.on_break_since, checkedOut: time(att?.check_out_at ?? null) }} />
        </div>
      </Card>
      <Card>
        <CardHeader title="My training" />
        <ul className="divide-y divide-border">
          {(trainings ?? []).map((t) => (
            <li key={t.id} className="px-5 py-2 text-sm">
              <Badge tone={t.competency === "competent" ? "success" : "warning"}>{TRAINING_LABEL[t.kind]}</Badge> {t.title}
              <span className="block text-xs text-text-muted">
                {formatDate(t.trained_on)}
                {t.valid_until ? ` · valid until ${formatDate(t.valid_until)}` : ""}
              </span>
            </li>
          ))}
          {!trainings?.length && <li className="px-5 py-3 text-sm text-text-muted">No training recorded yet.</li>}
        </ul>
      </Card>
      <Card>
        <CardHeader title="Leave" eyebrow="Prior approval needed · Fri–Sun only for emergencies" />
        <div className="p-5">
          <LeaveForm balance={balances.get(staffId) ?? null} />
        </div>
        <ul className="divide-y divide-border border-t border-border">
          {(leaves ?? []).map((l) => (
            <li key={l.id} className="flex flex-wrap items-center gap-2 px-5 py-2 text-sm">
              <Badge tone={l.status === "approved" ? "success" : l.status === "rejected" ? "danger" : "warning"}>{l.status}</Badge>
              <span className="flex-1">
                {formatDate(l.from_date)} – {formatDate(l.to_date)} · {l.kind}
                {l.decision_note ? ` · ${l.decision_note}` : ""}
              </span>
              {l.status === "pending" && <DecisionButtons id={l.id} type="leave" own />}
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardHeader title="Shift change" eyebrow="Manager approval needed" />
        <div className="p-5">
          <ShiftChangeForm staff={staff} currentShift={myShift} />
        </div>
        <ul className="divide-y divide-border border-t border-border">
          {(shifts ?? []).map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 px-5 py-2 text-sm">
              <Badge tone={s.status === "approved" ? "success" : s.status === "rejected" ? "danger" : "warning"}>{s.status}</Badge>
              <span className="flex-1">
                {formatDate(s.work_date)} · {s.current_shift} → {s.requested_shift}
              </span>
              {s.status === "pending" && <DecisionButtons id={s.id} type="shift" own />}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

async function Team({ me, branchId, today, staffRows }: { me: string; branchId: string; today: string; staffRows: StaffRow[] }) {
  const supabase = await createClient();
  const [{ data: att }, { data: leaves }, { data: shifts }, { data: onLeave }, { data: extra }] = await Promise.all([
    supabase.from("staff_attendance").select("id, staff_id, check_in_at, late_minutes, on_break_since, lunch_batch, check_out_at, handover_note, staff_profiles(full_name, role_key)").eq("branch_id", branchId).eq("work_date", today).order("check_in_at"),
    supabase.from("leave_requests").select("id, staff_id, from_date, to_date, kind, reason, is_emergency, staff_profiles!leave_requests_staff_id_fkey(full_name)").eq("status", "pending").order("from_date"),
    supabase.from("shift_change_requests").select("id, staff_id, work_date, current_shift, requested_shift, reason, staff_profiles!shift_change_requests_staff_id_fkey(full_name)").eq("status", "pending").order("work_date"),
    supabase.from("leave_requests").select("staff_id").eq("status", "approved").lte("from_date", today).gte("to_date", today),
    supabase.from("staff_branches").select("staff_id").eq("branch_id", branchId),
  ]);
  // Today's roster: everyone who works at this branch, with their usual shift and lunch batch.
  const here = new Set([...staffRows.filter((s) => s.home_branch_id === branchId).map((s) => s.id), ...(extra ?? []).map((e) => e.staff_id)]);
  const leaveToday = new Set((onLeave ?? []).map((l) => l.staff_id));
  const checkedIn = new Set((att ?? []).filter((a) => !a.check_out_at).map((a) => a.staff_id));
  const checkedOut = new Set((att ?? []).filter((a) => a.check_out_at).map((a) => a.staff_id));
  const onBreak = new Set((att ?? []).filter((a) => a.on_break_since && !a.check_out_at).map((a) => a.staff_id));
  const roster = staffRows.filter((s) => here.has(s.id) && s.role_key !== "super_admin");
  const atReception = (att ?? []).filter((a) => (a.staff_profiles as { role_key: string } | null)?.role_key === "front_desk" && !a.check_out_at && !a.on_break_since).length;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card className="lg:col-span-2">
        <CardHeader
          title="Who is in today"
          eyebrow="Attendance register"
          actions={atReception === 0 ? <Badge tone="danger">Reception unattended</Badge> : <Badge tone="success">Reception covered ({atReception})</Badge>}
        />
        <ul className="divide-y divide-border">
          {(att ?? []).map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 px-5 py-2 text-sm">
              <span className="flex-1 font-semibold">{(a.staff_profiles as { full_name: string } | null)?.full_name}</span>
              <span className="text-text-muted">in {time(a.check_in_at)}</span>
              {a.late_minutes > 0 && <Badge tone="danger">{a.late_minutes} min late</Badge>}
              {a.on_break_since && <Badge tone="info">Lunch batch {a.lunch_batch ?? "?"}</Badge>}
              {a.check_out_at && <span className="text-text-muted">out {time(a.check_out_at)}</span>}
              {a.handover_note && <span className="w-full text-xs text-text-muted">Handover: {a.handover_note}</span>}
            </li>
          ))}
          {!att?.length && <li className="px-5 py-3 text-sm text-text-muted">Nobody has checked in yet.</li>}
        </ul>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title="Today's roster" eyebrow="Usual shift and lunch batch · set them in Staff files" />
        <ul className="divide-y divide-border">
          {roster.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-2 text-sm">
              <span className="flex-1">
                <span className="font-semibold">{s.full_name}</span>
                <span className="ml-2 text-xs text-text-muted">{(s.roles as { label: string } | null)?.label ?? s.role_key}</span>
              </span>
              <span className="tabular-nums text-text-muted">{shiftText(s) ?? "No shift set"}</span>
              {s.lunch_batch ? <Badge tone="info">Lunch {s.lunch_batch}</Badge> : null}
              {leaveToday.has(s.id) ? (
                <Badge tone="warning">On leave</Badge>
              ) : onBreak.has(s.id) ? (
                <Badge tone="info">On lunch</Badge>
              ) : checkedIn.has(s.id) ? (
                <Badge tone="success">In</Badge>
              ) : checkedOut.has(s.id) ? (
                <Badge>Checked out</Badge>
              ) : (
                <Badge>Not in yet</Badge>
              )}
            </li>
          ))}
          {!roster.length && <li className="px-5 py-3 text-sm text-text-muted">No staff at this branch.</li>}
        </ul>
      </Card>
      <Card>
        <CardHeader title="Leave requests to decide" />
        <ul className="divide-y divide-border">
          {(leaves ?? []).filter((l) => l.staff_id !== me).map((l) => (
            <li key={l.id} className="px-5 py-3 text-sm">
              <p>
                <span className="font-semibold">{(l.staff_profiles as { full_name: string } | null)?.full_name}</span> · {formatDate(l.from_date)} – {formatDate(l.to_date)} · {l.kind}
                {l.is_emergency && <Badge tone="danger" className="ml-2">Emergency</Badge>}
              </p>
              <p className="text-text-muted">{l.reason}</p>
              <DecisionButtons id={l.id} type="leave" own={false} />
            </li>
          ))}
          {!(leaves ?? []).some((l) => l.staff_id !== me) && <li className="px-5 py-3 text-sm text-text-muted">Nothing waiting.</li>}
        </ul>
      </Card>
      <Card>
        <CardHeader title="Shift changes to decide" />
        <ul className="divide-y divide-border">
          {(shifts ?? []).filter((s) => s.staff_id !== me).map((s) => (
            <li key={s.id} className="px-5 py-3 text-sm">
              <p>
                <span className="font-semibold">{(s.staff_profiles as { full_name: string } | null)?.full_name}</span> · {formatDate(s.work_date)} · {s.current_shift} → {s.requested_shift}
              </p>
              <p className="text-text-muted">{s.reason}</p>
              <DecisionButtons id={s.id} type="shift" own={false} />
            </li>
          ))}
          {!(shifts ?? []).some((s) => s.staff_id !== me) && <li className="px-5 py-3 text-sm text-text-muted">Nothing waiting.</li>}
        </ul>
      </Card>
    </div>
  );
}

async function Training({ staff, canRecord }: { staff: { id: string; name: string }[]; canRecord: boolean }) {
  const supabase = await createClient();
  const { data: rows } = await supabase.from("training_records").select("id, kind, title, equipment_kind, trainer, trained_on, valid_until, competency, staff_profiles!training_records_staff_id_fkey(full_name)").order("trained_on", { ascending: false }).limit(200);
  return (
    <div className="flex flex-col gap-5">
      {canRecord && (
        <Card>
          <CardHeader title="Record training" eyebrow="SOP 9.3 · equipment training authorises a person to operate that machine type" />
          <div className="p-5">
            <TrainingForm staff={staff} />
          </div>
        </Card>
      )}
      <Card>
        <CardHeader title="Staff training register" />
        <ul className="divide-y divide-border">
          {(rows ?? []).map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-2 px-5 py-2 text-sm">
              <Badge tone={t.competency === "competent" ? "success" : "warning"}>{TRAINING_LABEL[t.kind]}</Badge>
              <span className="flex-1">
                <span className="font-semibold">{(t.staff_profiles as { full_name: string } | null)?.full_name}</span> · {t.title}
                {t.equipment_kind ? ` (${t.equipment_kind})` : ""}
                <span className="block text-xs text-text-muted">
                  {t.trainer} · {formatDate(t.trained_on)}
                  {t.valid_until ? ` · valid until ${formatDate(t.valid_until)}` : ""}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

type StaffRow = { id: string; full_name: string; role_key: string; home_branch_id: string; reports_to: string | null; shift_start: string | null; shift_end: string | null; lunch_batch: number | null; roles: unknown };
async function People({ staffRows, staff, canEdit, canSchedule, canNote }: { staffRows: StaffRow[]; staff: { id: string; name: string }[]; canEdit: boolean; canSchedule: boolean; canNote: boolean }) {
  const supabase = await createClient();
  const [{ data: lists }, { data: notes }, balances] = await Promise.all([
    supabase.from("staff_checklists").select("id, staff_id, kind, items, completed_at"),
    supabase.from("staff_conduct_notes").select("id, kind, note, created_at, staff_profiles!staff_conduct_notes_staff_id_fkey(full_name)").order("created_at", { ascending: false }).limit(50),
    leaveBalances(),
  ]);
  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader title="Staff" eyebrow="Usual shift & lunch batch · leave left · reporting manager (leave & shift approvals) · joining and exit checklists" />
        <ul className="divide-y divide-border">
          {staffRows.map((s) => (
            <li key={s.id} className="grid gap-3 px-5 py-3 text-sm md:grid-cols-[1fr_auto_1.2fr]">
              <span className="flex flex-col gap-1.5">
                <span>
                  <span className="font-semibold">{s.full_name}</span>
                  <span className="block text-xs text-text-muted">
                    {(s.roles as { label: string } | null)?.label ?? s.role_key}
                    {balances.get(s.id) ? ` · leave left ${Math.max(balances.get(s.id)!.remaining - balances.get(s.id)!.pending, 0)} of ${balances.get(s.id)!.entitled}` : ""}
                  </span>
                </span>
                <ScheduleEditor staffId={s.id} start={hhmm(s.shift_start)} end={hhmm(s.shift_end)} lunchBatch={s.lunch_batch} canEdit={canSchedule} />
              </span>
              {canEdit ? <ManagerSelect staffId={s.id} value={s.reports_to ?? ""} staff={staff} /> : <span />}
              {canEdit ? (
                <StaffChecklistControls
                  staffId={s.id}
                  checklists={(lists ?? []).filter((c) => c.staff_id === s.id).map((c) => ({ id: c.id, kind: c.kind, items: c.items as { label: string; done: boolean }[], completedAt: c.completed_at }))}
                />
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
      </Card>
      {canNote && (
        <Card>
          <CardHeader title="Conduct log" eyebrow="Repeated violations are reported to management (staff rules: implementation & compliance)" />
          <div className="p-5">
            <ConductNoteForm staff={staff} />
          </div>
          <ul className="divide-y divide-border border-t border-border">
            {(notes ?? []).map((n) => (
              <li key={n.id} className="px-5 py-2 text-sm">
                <Badge tone={n.kind === "appreciation" ? "success" : "warning"}>{n.kind.replace("_", " ")}</Badge> <span className="font-semibold">{(n.staff_profiles as { full_name: string } | null)?.full_name}</span> · {n.note}
                <span className="block text-xs text-text-muted">{formatDateTime(n.created_at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

async function SopRegister({ me, seeAll }: { me: string; seeAll: boolean }) {
  const supabase = await createClient();
  const [{ data: docs }, { data: acks }, { data: roleRows }] = await Promise.all([
    supabase.from("sop_documents").select("id, title, version, effective_date, role_keys, file_path, approved_by, review_due").eq("status", "active").order("title"),
    supabase.from("sop_acknowledgements").select("id, staff_id, sop_document_id, employee_name, designation, acknowledged_at, signature, branches(code)").order("acknowledged_at", { ascending: false }),
    supabase.from("roles").select("key, label"),
  ]);
  const roleLabel = new Map((roleRows ?? []).map((r) => [r.key, r.label]));
  const links = await Promise.all(
    (docs ?? []).map(async (d) => [d.id, d.file_path ? (await supabase.storage.from("sop-documents").createSignedUrl(d.file_path, 3600)).data?.signedUrl ?? null : null] as const),
  );
  const href = new Map(links);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="SOP library" eyebrow="Reviewed annually by Management" />
        <ul className="divide-y divide-border">
          {(docs ?? []).map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
              <span className="min-w-0 flex-1">
                <span className="font-semibold">{d.title}</span> <span className="text-text-muted">v{d.version}</span>
                <span className="block text-xs text-text-muted">
                  For: {d.role_keys.map((k: string) => roleLabel.get(k) ?? k).join(", ")} · effective {formatDate(d.effective_date)}
                  {d.review_due ? ` · review due ${formatDate(d.review_due)}` : ""}
                </span>
              </span>
              {href.get(d.id) && (
                <a href={href.get(d.id)!} target="_blank" rel="noreferrer" className={buttonClass("secondary", "sm")}>
                  Open
                </a>
              )}
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardHeader title={seeAll ? "Acknowledgements" : "My acknowledgement"} />
        <ul className="divide-y divide-border">
          {(acks ?? [])
            .filter((a) => seeAll || a.staff_id === me)
            .map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-5 py-2 text-sm">
                <span className="flex-1">
                  <span className="font-semibold">{a.employee_name}</span> · {a.designation} · {(a.branches as { code: string } | null)?.code}
                  <span className="block text-xs text-text-muted">{formatDateTime(a.acknowledged_at)}</span>
                </span>
                <SignatureView strokes={a.signature as number[][]} className="h-10 w-24 rounded border border-border bg-white" />
              </li>
            ))}
        </ul>
      </Card>
    </div>
  );
}

async function MonthlyReport({ month }: { month: string }) {
  const supabase = await createClient();
  const from = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const to = new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
  const [{ data: att }, { data: leaves }, { data: staff }, balances] = await Promise.all([
    supabase.from("staff_attendance").select("staff_id, late_minutes, check_in_at, check_out_at, break_minutes").gte("work_date", from).lte("work_date", to),
    supabase.from("leave_requests").select("staff_id, from_date, to_date").eq("status", "approved").lte("from_date", to).gte("to_date", from),
    supabase.from("staff_profiles").select("id, full_name, role_key, roles(label)").eq("is_active", true).order("full_name"),
    leaveBalances(to),
  ]);
  const rows = (staff ?? []).map((s) => {
    const mine = (att ?? []).filter((a) => a.staff_id === s.id);
    const hours = mine.reduce((h, a) => h + (a.check_out_at ? (new Date(a.check_out_at).getTime() - new Date(a.check_in_at).getTime()) / 3.6e6 - a.break_minutes / 60 : 0), 0);
    const leaveDays = (leaves ?? [])
      .filter((l) => l.staff_id === s.id)
      .reduce((d, l) => d + (Math.min(+new Date(l.to_date), +new Date(to)) - Math.max(+new Date(l.from_date), +new Date(from))) / 864e5 + 1, 0);
    const bal = balances.get(s.id);
    return { name: s.full_name, role: (s.roles as { label: string } | null)?.label ?? s.role_key, present: mine.length, late: mine.filter((a) => a.late_minutes > 0).length, lateMinutes: mine.reduce((t, a) => t + a.late_minutes, 0), hours: Math.round(hours * 10) / 10, leaveDays, leaveLeft: bal ? `${bal.remaining} of ${bal.entitled}` : "—" };
  });
  return (
    <Card>
      <CardHeader
        title={`Attendance & manpower · ${new Date(from).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}`}
        eyebrow="Monthly HR report (SOP 13.2) · export for salary calculation"
        actions={
          <span className="flex items-center gap-3">
            <form action="/hr" className="flex gap-2">
              <input type="hidden" name="tab" value="report" />
              <input type="month" name="month" defaultValue={month} className="h-9 rounded-[var(--radius-control)] border border-border bg-shell px-2 text-sm" />
              <button type="submit" className={buttonClass("secondary", "sm")}>
                Show
              </button>
            </form>
            <a href={`/hr/export?month=${month}`} className={buttonClass("secondary", "sm")}>
              Export CSV
            </a>
          </span>
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-surface-sunken text-left text-xs text-text-muted">
            <tr>
              {["Employee", "Role", "Days present", "Late days", "Late minutes", "Hours worked", "Approved leave days", "Leave left (year)"].map((h) => (
                <th key={h} className="px-4 py-2 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name} className="border-t border-border">
                <td className="px-4 py-2 font-semibold">{r.name}</td>
                <td className="px-4 py-2 text-text-muted">{r.role}</td>
                <td className="px-4 py-2 tabular-nums">{r.present}</td>
                <td className={cn("px-4 py-2 tabular-nums", r.late >= 3 && "font-semibold text-destructive")}>{r.late}</td>
                <td className="px-4 py-2 tabular-nums">{r.lateMinutes}</td>
                <td className="px-4 py-2 tabular-nums">{r.hours}</td>
                <td className="px-4 py-2 tabular-nums">{r.leaveDays}</td>
                <td className="px-4 py-2 tabular-nums">{r.leaveLeft}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-5 py-3 text-xs text-text-muted">Times in IST. Hours exclude breaks; days without a check-out count no hours.</p>
    </Card>
  );
}
