import Link from "@/components/ui/link";
import { Card, CardHeader } from "@/components/ui/card";
import { can, type StaffContext } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { addDays, zonedToUtcIso, zonedToday } from "@/lib/time";
import { cn } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";

const TZ = "Asia/Kolkata";

function Tile({ label, value, hint, href, warn }: { label: string; value: string | number; hint?: string; href?: string; warn?: boolean }) {
  const body = (
    <>
      <p className="eyebrow">{label}</p>
      <p className={cn("mt-2 font-figure text-[21px] leading-none tabular-nums sm:text-[26px]", warn ? "text-status-no-show" : "text-text")}>{value}</p>
      {hint && <p className="mt-1 text-xs text-text-muted">{hint}</p>}
    </>
  );
  const cls = "block rounded-[var(--radius-card)] border border-border bg-surface p-4";
  return href ? (
    <Link href={href} className={cn(cls, "hover:border-primary")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** PRD §6.14 role-aware dashboard panels: each block shows only when the role can see the data behind it. */
export async function RolePanels({ ctx }: { ctx: StaffContext }) {
  const supabase = await createClient();
  const today = zonedToday(TZ);
  const monthStart = `${today.slice(0, 8)}01`;
  const dayStart = zonedToUtcIso(today, 0, TZ);
  const dayEnd = zonedToUtcIso(addDays(today, 1), 0, TZ);
  const branchIds = ctx.activeBranch ? [ctx.activeBranch.id] : ctx.branches.map((b) => b.id);
  const me = ctx.staff.id;
  const billing = can(ctx, "billing", "view");
  const enq = can(ctx, "enquiries", "view");
  const pharmacy = can(ctx, "pharmacy", "view");
  const manager = can(ctx, "operations", "approve") || ctx.isSuperAdmin;

  const [inv, pays, myAppts, myTasks, myEnq, overdueTasks, sessionsDue, stock, todayAppts, myComm] = await Promise.all([
    billing ? supabase.from("invoices").select("branch_id, invoice_date, total_paise, credited_paise, balance_paise").in("branch_id", branchIds).neq("status", "void").gte("invoice_date", monthStart).lte("invoice_date", today).limit(20000) : null,
    billing ? supabase.from("payments").select("branch_id, amount_paise, received_at").in("branch_id", branchIds).eq("status", "completed").gte("received_at", zonedToUtcIso(monthStart, 0, TZ)).lt("received_at", dayEnd).limit(20000) : null,
    supabase.from("appointments").select("id, status").eq("staff_id", me).gte("starts_at", dayStart).lt("starts_at", dayEnd).not("status", "in", "(draft,cancelled)"),
    supabase.from("care_tasks").select("id, due_at").eq("assigned_staff_id", me).in("status", ["open", "in_progress"]),
    enq ? supabase.from("enquiries").select("id, next_follow_up, counsellor_id, branch_id").in("branch_id", branchIds).not("status", "in", "(won,lost)").limit(2000) : null,
    supabase.from("care_tasks").select("id", { count: "exact", head: true }).in("branch_id", branchIds).in("status", ["open", "in_progress"]).lt("due_at", new Date().toISOString()),
    can(ctx, "patients", "view")
      ? supabase.from("package_instance_sessions").select("id, package_instances!inner(branch_id, status)", { count: "exact", head: true }).eq("status", "pending").is("appointment_id", null).lte("planned_date", addDays(today, 7)).in("package_instances.branch_id", branchIds).eq("package_instances.status", "active")
      : null,
    pharmacy ? supabase.from("stock_alerts").select("product_id, low, expires_30d, expired_qty").in("branch_id", branchIds) : null,
    manager ? supabase.from("appointments").select("branch_id, status, staff:staff_profiles!appointments_staff_id_fkey(full_name)").in("branch_id", branchIds).gte("starts_at", dayStart).lt("starts_at", dayEnd).not("status", "in", "(draft,cancelled)") : null,
    supabase.from("commission_entries").select("amount_paise").eq("staff_id", me).neq("status", "reversed").gte("earned_on", monthStart),
  ]);
  const earned = (myComm.data ?? []).reduce((s, e) => s + e.amount_paise, 0);

  const invoices = inv?.data ?? [];
  const payments = pays?.data ?? [];
  const sumBy = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);
  const billedToday = sumBy(invoices.filter((i) => i.invoice_date === today), (i) => i.total_paise - i.credited_paise);
  const billedMtd = sumBy(invoices, (i) => i.total_paise - i.credited_paise);
  const collectedToday = sumBy(payments.filter((p) => p.received_at >= dayStart), (p) => p.amount_paise);
  const collectedMtd = sumBy(payments, (p) => p.amount_paise);
  const pendingMtd = sumBy(invoices, (i) => Math.max(0, i.balance_paise));
  const enquiries = myEnq?.data ?? [];
  const enqDue = enquiries.filter((e) => e.next_follow_up && e.next_follow_up <= today);
  const mineEnq = enquiries.filter((e) => e.counsellor_id === me);
  const tasks = myTasks.data ?? [];
  const stockRows = stock?.data ?? [];
  const low = stockRows.filter((s) => s.low).length;
  const expiring = stockRows.filter((s) => s.expires_30d || Number(s.expired_qty ?? 0) > 0).length;

  // Provider load today (managers).
  const load = new Map<string, { n: number; done: number }>();
  for (const a of todayAppts?.data ?? []) {
    const k = (a.staff as { full_name: string } | null)?.full_name ?? "Unassigned";
    const g = load.get(k) ?? { n: 0, done: 0 };
    g.n += 1;
    if (a.status === "completed") g.done += 1;
    load.set(k, g);
  }

  // Cross-branch comparison: super admin looking at "All branches".
  const compare = ctx.isSuperAdmin && !ctx.activeBranch && ctx.branches.length > 1;

  return (
    <div className="mb-6 flex flex-col gap-6">
      {billing && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-text-muted">Money · billed / collected / pending</h2>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Tile label="Billed today" value={formatINR(billedToday)} href="/billing" />
            <Tile label="Collected today" value={formatINR(collectedToday)} href="/billing" />
            <Tile label="Billed this month" value={formatINR(billedMtd)} href="/reports" />
            <Tile label="Collected this month" value={formatINR(collectedMtd)} href="/reports" />
            <Tile label="Pending (this month's bills)" value={formatINR(pendingMtd)} href="/reports/library/rev-dues-aging" warn={pendingMtd > 0} />
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold text-text-muted">My work today</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {(myAppts.data ?? []).length > 0 && <Tile label="My appointments" value={(myAppts.data ?? []).length} hint={`${(myAppts.data ?? []).filter((a) => a.status === "completed").length} done`} href="/appointments" />}
          <Tile label="My open tasks" value={tasks.length} hint={`${tasks.filter((t) => t.due_at && t.due_at < new Date().toISOString()).length} overdue`} href="/tasks" warn={tasks.some((t) => t.due_at && t.due_at < new Date().toISOString())} />
          {enq && mineEnq.length > 0 && <Tile label="My open enquiries" value={mineEnq.length} hint={`${mineEnq.filter((e) => e.next_follow_up && e.next_follow_up <= today).length} to follow up`} href="/enquiries?mine=1" />}
          {(enq || can(ctx, "patients", "view")) && <Tile label="Follow-ups due" value={enqDue.length + (overdueTasks.count ?? 0)} hint="Enquiries + overdue tasks" href="/followups" warn={enqDue.length + (overdueTasks.count ?? 0) > 0} />}
          {sessionsDue && <Tile label="Package sessions to book" value={sessionsDue.count ?? 0} hint="Due within 7 days, not booked" href="/followups#sessions" />}
          {pharmacy && <Tile label="Stock alerts" value={low + expiring} hint={`${low} low · ${expiring} expiring / expired`} href="/pharmacy?tab=alerts" warn={low + expiring > 0} />}
          <Tile label="My incentives" value={formatINR(earned)} hint="Earned this month" href="/commissions" />
        </div>
      </section>

      {manager && load.size > 0 && (
        <Card>
          <CardHeader title="Provider load today" eyebrow="Appointments per person (utilisation)" actions={<Link href="/reports/library/appt-doctor-util" className={buttonClass("secondary", "sm")}>Utilisation report</Link>} />
          <ul className="grid gap-x-6 divide-y divide-border px-5 sm:grid-cols-2 sm:divide-y-0">
            {[...load].sort((a, b) => b[1].n - a[1].n).map(([k, v]) => (
              <li key={k} className="flex items-center gap-3 py-2 text-sm">
                <span className="w-40 truncate">{k}</span>
                <span className="h-2 flex-1 rounded-full bg-surface-sunken">
                  <span className="block h-2 rounded-full bg-primary" style={{ width: `${Math.min(100, (v.n / Math.max(...[...load.values()].map((x) => x.n))) * 100)}%` }} />
                </span>
                <span className="w-16 text-right tabular-nums text-text-muted">
                  {v.done}/{v.n}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {compare && billing && (
        <Card>
          <CardHeader title="Branches this month" eyebrow="Super admin · cross-branch comparison" actions={<Link href="/reports/library/x-branch" className={buttonClass("secondary", "sm")}>Full comparison</Link>} />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-text-muted">
                <tr>
                  <th className="px-5 py-2">Branch</th>
                  <th className="py-2 pr-3 text-right">Billed</th>
                  <th className="py-2 pr-3 text-right">Collected</th>
                  <th className="py-2 pr-3 text-right">Pending</th>
                  <th className="py-2 pr-5 text-right">Open enquiries</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {ctx.branches.map((b) => {
                  const bi = invoices.filter((i) => i.branch_id === b.id);
                  return (
                    <tr key={b.id}>
                      <td className="px-5 py-2 font-semibold">{b.name}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatINR(sumBy(bi, (i) => i.total_paise - i.credited_paise))}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatINR(sumBy(payments.filter((p) => p.branch_id === b.id), (p) => p.amount_paise))}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{formatINR(sumBy(bi, (i) => Math.max(0, i.balance_paise)))}</td>
                      <td className="py-2 pr-5 text-right tabular-nums">{enquiries.filter((e) => e.branch_id === b.id).length}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
