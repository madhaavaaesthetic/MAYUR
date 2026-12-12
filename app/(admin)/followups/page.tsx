import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { addDays, zonedToday } from "@/lib/time";
import { cn, formatDate, formatDateTime, formatPhone } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Follow-ups" };

type Item = { key: string; href: string; who: string; what: string; when: string; whenLabel: string; owner: string | null; ownerId: string | null; overdue: boolean };

/**
 * PRD §6.6 / SOP: one place for everything that needs chasing — enquiry follow-ups, patient follow-up calls,
 * review visits the doctor asked for, package sessions not yet booked, and overdue delegated tasks.
 */
export default async function FollowupsPage({ searchParams }: { searchParams: Promise<{ mine?: string; days?: string }> }) {
  const ctx = await requireStaff();
  const { mine: mineParam, days: daysParam } = await searchParams;
  const mine = mineParam === "1";
  // How far ahead to look. Review dates are usually weeks away, so the default shows the next month.
  const RANGES = [7, 30, 90] as const;
  const days = RANGES.find((d) => String(d) === daysParam) ?? 30;
  const me = ctx.staff.id;
  const branchIds = ctx.activeBranch ? [ctx.activeBranch.id] : ctx.branches.map((b) => b.id);
  const today = zonedToday("Asia/Kolkata");
  const soon = addDays(today, days);
  const nowIso = new Date().toISOString();
  const supabase = await createClient();
  const canEnq = can(ctx, "enquiries", "view");
  const canPatients = can(ctx, "patients", "view");

  const [enq, tasks, consults, treatments, sessions] = await Promise.all([
    canEnq
      ? supabase
          .from("enquiries")
          .select("id, name, phone, interest, next_follow_up, counsellor_id, counsellor:staff_profiles!enquiries_counsellor_id_fkey(full_name)")
          .in("branch_id", branchIds)
          .not("status", "in", "(won,lost)")
          .lte("next_follow_up", soon)
          .order("next_follow_up")
          .limit(300)
      : Promise.resolve({ data: [] }),
    supabase
      .from("care_tasks")
      .select("id, kind, title, due_at, status, assigned_staff_id, assigned_role, patients(full_name, phone), assignee:staff_profiles!care_tasks_assigned_staff_id_fkey(full_name)")
      .in("branch_id", branchIds)
      .in("status", ["open", "in_progress"])
      .lte("due_at", `${soon}T23:59:59+05:30`)
      .order("due_at")
      .limit(300),
    canPatients
      ? supabase
          .from("consultations")
          .select("id, patient_id, follow_up_date, appointment_id, doctor:staff_profiles!consultations_doctor_id_fkey(id, full_name), patients(full_name, phone)")
          .in("branch_id", branchIds)
          .gte("follow_up_date", addDays(today, -30))
          .lte("follow_up_date", soon)
          .limit(300)
      : Promise.resolve({ data: [] }),
    canPatients
      ? supabase
          .from("treatment_records")
          .select("id, patient_id, follow_up_date, procedure_name, performed_by, performer_name, patients(full_name, phone)")
          .in("branch_id", branchIds)
          .gte("follow_up_date", addDays(today, -30))
          .lte("follow_up_date", soon)
          .limit(300)
      : Promise.resolve({ data: [] }),
    canPatients
      ? supabase
          .from("package_instance_sessions")
          .select("id, seq, name, planned_date, package_instances!inner(id, patient_id, branch_id, status, name, sold_by, patients(full_name, phone))")
          .eq("status", "pending")
          .is("appointment_id", null)
          .lte("planned_date", soon)
          .in("package_instances.branch_id", branchIds)
          .eq("package_instances.status", "active")
          .order("planned_date")
          .limit(300)
      : Promise.resolve({ data: [] }),
  ]);

  // Review visits are only "due" when the patient has nothing booked from a few days before the date.
  const reviewPatients = [...new Set([...(consults.data ?? []).map((c) => c.patient_id), ...(treatments.data ?? []).map((t) => t.patient_id)])];
  const { data: booked } = reviewPatients.length
    ? await supabase.from("appointments").select("patient_id, starts_at").in("patient_id", reviewPatients).not("status", "in", "(cancelled,no_show,draft)").gte("starts_at", `${addDays(today, -40)}T00:00:00+05:30`)
    : { data: [] as { patient_id: string | null; starts_at: string }[] };
  const hasVisit = (patientId: string, date: string) => (booked ?? []).some((b) => b.patient_id === patientId && b.starts_at.slice(0, 10) >= addDays(date, -3));

  const when = (d: string) => (d < today ? `overdue since ${formatDate(d)}` : d === today ? "today" : formatDate(d));
  type P = { full_name: string; phone: string | null } | null;

  const groups: { key: string; title: string; eyebrow: string; items: Item[] }[] = [
    {
      key: "enquiries",
      title: "Enquiry follow-ups",
      eyebrow: "Call back and move the enquiry on",
      items: (enq.data ?? []).map((e) => ({
        key: e.id,
        href: `/enquiries/${e.id}`,
        who: `${e.name}${e.phone ? ` · ${formatPhone(e.phone)}` : ""}`,
        what: e.interest,
        when: e.next_follow_up!,
        whenLabel: when(e.next_follow_up!),
        owner: (e.counsellor as { full_name: string } | null)?.full_name ?? null,
        ownerId: e.counsellor_id,
        overdue: e.next_follow_up! < today,
      })),
    },
    {
      key: "tasks",
      title: "Tasks due",
      eyebrow: "Delegated work, patient follow-up calls, dispensing and procedures",
      items: (tasks.data ?? []).map((t) => {
        const d = new Date(t.due_at!).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
        return {
          key: t.id,
          href: `/tasks/${t.id}`,
          who: (t.patients as P)?.full_name ? `${(t.patients as P)!.full_name}${(t.patients as P)!.phone ? ` · ${formatPhone((t.patients as P)!.phone)}` : ""}` : "—",
          what: `${t.title}${t.status === "in_progress" ? " (in progress)" : ""}`,
          when: d,
          whenLabel: t.due_at! < nowIso ? `overdue · ${formatDateTime(t.due_at!)}` : formatDateTime(t.due_at!),
          owner: (t.assignee as { full_name: string } | null)?.full_name ?? (t.assigned_role ? `any ${t.assigned_role.replace("_", " ")}` : null),
          ownerId: t.assigned_staff_id,
          overdue: t.due_at! < nowIso,
        };
      }),
    },
    {
      key: "reviews",
      title: "Review visits to book",
      eyebrow: "Follow-up date set by the doctor or after a treatment, nothing booked yet",
      items: [
        ...(consults.data ?? [])
          .filter((c) => c.patient_id && !hasVisit(c.patient_id, c.follow_up_date!))
          .map((c) => {
            const doc = c.doctor as { id: string; full_name: string } | null;
            return {
              key: `c${c.id}`,
              href: `/patients/${c.patient_id}`,
              who: `${(c.patients as P)?.full_name ?? "—"}${(c.patients as P)?.phone ? ` · ${formatPhone((c.patients as P)!.phone)}` : ""}`,
              what: "Doctor review after consultation",
              when: c.follow_up_date!,
              whenLabel: when(c.follow_up_date!),
              owner: doc?.full_name ?? null,
              ownerId: doc?.id ?? null,
              overdue: c.follow_up_date! < today,
            };
          }),
        ...(treatments.data ?? [])
          .filter((t) => t.patient_id && !hasVisit(t.patient_id, t.follow_up_date!))
          .map((t) => ({
            key: `t${t.id}`,
            href: `/patients/${t.patient_id}`,
            who: `${(t.patients as P)?.full_name ?? "—"}${(t.patients as P)?.phone ? ` · ${formatPhone((t.patients as P)!.phone)}` : ""}`,
            what: `Review after ${t.procedure_name ?? "treatment"}`,
            when: t.follow_up_date!,
            whenLabel: when(t.follow_up_date!),
            owner: t.performer_name,
            ownerId: t.performed_by,
            overdue: t.follow_up_date! < today,
          })),
      ].sort((a, b) => a.when.localeCompare(b.when)),
    },
    {
      key: "sessions",
      title: "Package sessions to schedule",
      eyebrow: "Planned date reached, no appointment booked",
      items: (sessions.data ?? []).map((s) => {
        const pi = s.package_instances as unknown as { id: string; patient_id: string; name: string; sold_by: string | null; patients: P };
        return {
          key: s.id,
          href: `/appointments/new?patient=${pi.patient_id}&session=${s.id}`,
          who: `${pi.patients?.full_name ?? "—"}${pi.patients?.phone ? ` · ${formatPhone(pi.patients.phone)}` : ""}`,
          what: `${pi.name} · session ${s.seq}${s.name ? ` (${s.name})` : ""}`,
          when: s.planned_date ?? today,
          whenLabel: s.planned_date ? when(s.planned_date) : "not planned",
          owner: null,
          ownerId: pi.sold_by,
          overdue: !!s.planned_date && s.planned_date < today,
        };
      }),
    },
  ].map((g) => ({ ...g, items: mine ? g.items.filter((i) => i.ownerId === me) : g.items }));

  const overdue = groups.reduce((n, g) => n + g.items.filter((i) => i.overdue).length, 0);
  const total = groups.reduce((n, g) => n + g.items.length, 0);

  return (
    <>
      <PageHeader
        eyebrow={`Follow-ups · ${ctx.activeBranch?.name ?? "all my branches"}`}
        title="What needs chasing"
        actions={
          <span className="flex flex-wrap items-center gap-2">
            {RANGES.map((d) => (
              <Link
                key={d}
                href={`/followups?days=${d}${mine ? "&mine=1" : ""}`}
                className={buttonClass(d === days ? "primary" : "ghost", "sm")}
                aria-current={d === days ? "true" : undefined}
              >
                Next {d} days
              </Link>
            ))}
            <Link href={`/followups?days=${days}${mine ? "" : "&mine=1"}`} className={buttonClass("secondary", "sm")}>
              {mine ? "Show everyone's" : "Only mine"}
            </Link>
          </span>
        }
      />
      <dl className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3">
          <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">Overdue</dt>
          <dd className={cn("mt-1 text-2xl font-semibold tabular-nums", overdue && "text-status-no-show")}>{overdue}</dd>
        </div>
        {groups.map((g) => (
          <a key={g.key} href={`#${g.key}`} className="rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3 hover:border-primary">
            <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">{g.title}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{g.items.length}</dd>
          </a>
        ))}
      </dl>
      {total === 0 && <p className="mb-5 text-sm text-text-muted">Nothing due in the next {days} days.</p>}
      <div className="flex flex-col gap-5">
        {groups
          .filter((g) => g.items.length)
          .map((g) => (
            <Card key={g.key} id={g.key}>
              <CardHeader title={g.title} eyebrow={g.eyebrow} />
              <ul className="divide-y divide-border">
                {g.items.map((i) => (
                  <li key={i.key}>
                    <Link href={i.href} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-sm hover:bg-surface-sunken">
                      <Badge tone={i.overdue ? "danger" : i.when === today ? "warning" : "neutral"}>{i.whenLabel}</Badge>
                      <span className="font-semibold">{i.who}</span>
                      <span className="min-w-0 flex-1 truncate text-text-muted">{i.what}</span>
                      {i.owner && <span className="text-xs text-text-muted">{i.owner}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
      </div>
    </>
  );
}
