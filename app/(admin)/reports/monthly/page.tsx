import type { Metadata } from "next";
import Link from "next/link";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { zonedToday } from "@/lib/time";

export const metadata: Metadata = { title: "Monthly MIS" };

/** Monthly MIS (SOP 13.2): revenue, service performance, conversion, inventory, finance, HR, patient experience, audit actions. */
export default async function MonthlyMisPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await requirePermission("reports", "view");
  const sp = await searchParams;
  const month = /^\d{4}-\d{2}$/.test(sp.month ?? "") ? sp.month! : zonedToday("Asia/Kolkata").slice(0, 7);
  const [y, m] = month.split("-").map(Number);
  const from = `${month}-01`;
  const to = new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
  const fromTs = `${from}T00:00:00+05:30`;
  const toTs = `${to}T23:59:59+05:30`;
  const branchIds = ctx.activeBranch ? [ctx.activeBranch.id] : ctx.branches.map((b) => b.id);
  const money = can(ctx, "billing", "view");
  const supabase = await createClient();
  const [inv, items, pays, credits, appts, tx, ledger, att, fb, complaints, incidents, obs, newPatients, enquiries] = await Promise.all([
    money ? supabase.from("invoices").select("total_paise, discount_paise, balance_paise, credited_paise").in("branch_id", branchIds).neq("status", "void").gte("invoice_date", from).lte("invoice_date", to) : Promise.resolve({ data: [] }),
    money
      ? supabase.from("invoice_items").select("description, kind, total_paise, invoices!inner(branch_id, invoice_date, status)").in("invoices.branch_id", branchIds).gte("invoices.invoice_date", from).lte("invoices.invoice_date", to).neq("invoices.status", "void").limit(20000)
      : Promise.resolve({ data: [] }),
    money ? supabase.from("payments").select("amount_paise").in("branch_id", branchIds).eq("status", "completed").gte("received_at", fromTs).lte("received_at", toTs) : Promise.resolve({ data: [] }),
    money ? supabase.from("credit_notes").select("amount_paise").in("branch_id", branchIds).gte("note_date", from).lte("note_date", to) : Promise.resolve({ data: [] }),
    supabase.from("appointments").select("type, status, patient_id").in("branch_id", branchIds).gte("starts_at", fromTs).lte("starts_at", toTs).limit(20000),
    supabase.from("treatment_records").select("id").in("branch_id", branchIds).gte("performed_at", fromTs).lte("performed_at", toTs),
    supabase.from("stock_ledger").select("movement, qty, unit_cost_paise").in("branch_id", branchIds).gte("created_at", fromTs).lte("created_at", toTs).in("movement", ["consumption", "internal_issue", "adjustment", "writeoff", "sale"]).limit(50000),
    supabase.from("staff_attendance").select("staff_id, late_minutes").in("branch_id", branchIds).gte("work_date", from).lte("work_date", to),
    supabase.from("patient_feedback").select("rating").in("branch_id", branchIds).gte("created_at", fromTs).lte("created_at", toTs),
    supabase.from("complaints").select("status").in("branch_id", branchIds).gte("created_at", fromTs).lte("created_at", toTs),
    supabase.from("incidents").select("status").in("branch_id", branchIds).gte("occurred_at", fromTs).lte("occurred_at", toTs),
    supabase.from("audit_observations").select("status, target_date").in("branch_id", branchIds),
    supabase.from("patients").select("id", { count: "exact", head: true }).in("registered_branch_id", branchIds).gte("created_at", fromTs).lte("created_at", toTs),
    supabase.from("enquiries").select("id", { count: "exact", head: true }).in("branch_id", branchIds).gte("created_at", fromTs).lte("created_at", toTs),
  ]);

  const sum = <T,>(rows: T[] | null | undefined, f: (r: T) => number) => (rows ?? []).reduce((s, r) => s + f(r), 0);
  const invoices = (inv.data ?? []) as { total_paise: number; discount_paise: number; balance_paise: number; credited_paise: number }[];
  const byService = new Map<string, { n: number; p: number }>();
  for (const it of (items.data ?? []) as { description: string; total_paise: number }[]) {
    const e = byService.get(it.description) ?? { n: 0, p: 0 };
    byService.set(it.description, { n: e.n + 1, p: e.p + it.total_paise });
  }
  const ap = (appts.data ?? []) as { type: string; status: string; patient_id: string | null }[];
  const holds = ap.filter((a) => !a.patient_id || a.status === "tentative" || a.status === "draft").length;
  const consults = ap.filter((a) => a.type === "consultation" && a.status === "completed").length;
  const procedures = ap.filter((a) => a.type === "procedure" && a.status === "completed").length;
  const led = (ledger.data ?? []) as { movement: string; qty: number; unit_cost_paise: number | null }[];
  // "+ 0" turns -0 into 0 so an empty month doesn't print "-₹0.00".
  const value = (...mv: string[]) => Math.round(-sum(led.filter((l) => mv.includes(l.movement)), (l) => Number(l.qty) * (l.unit_cost_paise ?? 0))) + 0;
  const variance = Math.round(sum(led.filter((l) => l.movement === "adjustment"), (l) => Number(l.qty) * (l.unit_cost_paise ?? 0)));
  const attRows = (att.data ?? []) as { staff_id: string; late_minutes: number }[];
  const ratings = ((fb.data ?? []) as { rating: number }[]).map((r) => r.rating);
  const today = zonedToday("Asia/Kolkata");
  const obsRows = (obs.data ?? []) as { status: string; target_date: string | null }[];
  const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : "—");

  const Section = ({ title, rows }: { title: string; rows: [string, string][] }) => (
    <Card>
      <CardHeader title={title} />
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 p-5 text-sm">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-text-muted">{k}</dt>
            <dd className="text-right font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );

  return (
    <>
      <PageHeader
        eyebrow={`Monthly MIS · ${ctx.activeBranch ? ctx.activeBranch.name : "All your branches"}`}
        title={new Date(`${from}T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
        actions={
          <Link href="/reports" className="text-sm font-semibold text-peacock hover:underline">
            ← Reports
          </Link>
        }
      />
      <Card className="mb-5 p-4">
        <form action="/reports/monthly" className="flex items-end gap-2 text-sm">
          <input type="month" name="month" defaultValue={month} className="h-9 rounded-[var(--radius-control)] border border-border bg-shell px-2" />
          <button type="submit" className="h-9 rounded-full border border-border bg-surface px-4 font-semibold">
            Show
          </button>
        </form>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {money ? (
          <Section
            title="Revenue"
            rows={[
              ["Invoiced (after credit notes)", formatINR(sum(invoices, (i) => i.total_paise - i.credited_paise))],
              ["Collected", formatINR(sum(pays.data as { amount_paise: number }[], (p) => p.amount_paise))],
              ["Invoices", String(invoices.length)],
            ]}
          />
        ) : (
          <Card>
            <EmptyState title="Revenue needs billing access" />
          </Card>
        )}
        <Section
          title="Service performance"
          rows={[...byService.entries()]
            .sort((a, b) => b[1].p - a[1].p)
            .slice(0, 8)
            .map(([k, v]) => [k, `${v.n} · ${formatINR(v.p, { compact: true })}`] as [string, string])
            .concat(byService.size ? [] : [["No sales", "—"]])}
        />
        <Section
          title="Patient conversion"
          rows={[
            ["New enquiries", String(enquiries.count ?? 0)],
            ["Unconfirmed bookings (holds)", String(holds)],
            ["New patients", String(newPatients.count ?? 0)],
            ["Consultations completed", String(consults)],
            ["Procedures completed", String(procedures)],
            ["Treatment records", String((tx.data ?? []).length)],
            ["Consultation → procedure", pct(procedures, consults)],
          ]}
        />
        <Section
          title="Inventory"
          rows={[
            ["Consumption (at cost)", formatINR(value("consumption", "internal_issue"))],
            ["Product sales (at cost)", formatINR(value("sale"))],
            ["Write-offs (at cost)", formatINR(value("writeoff"))],
            ["Stock-take variance (at cost)", formatINR(variance)],
          ]}
        />
        {money && (
          <Section
            title="Finance"
            rows={[
              ["Discounts given", formatINR(sum(invoices, (i) => i.discount_paise))],
              ["Credit notes / refunds", formatINR(sum(credits.data as { amount_paise: number }[], (c) => c.amount_paise))],
              ["Outstanding on this month's invoices", formatINR(sum(invoices, (i) => Math.max(0, i.balance_paise)))],
            ]}
          />
        )}
        <Section
          title="HR — attendance & manpower"
          rows={[
            ["Staff who attended", String(new Set(attRows.map((a) => a.staff_id)).size)],
            ["Attendance days", String(attRows.length)],
            ["Late arrivals", String(attRows.filter((a) => a.late_minutes > 0).length)],
          ]}
        />
        <Section
          title="Patient experience"
          rows={[
            ["Feedback responses", String(ratings.length)],
            ["Average rating", ratings.length ? `${(ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)}/5` : "—"],
            ["Complaints (closed)", `${(complaints.data ?? []).length} (${(complaints.data ?? []).filter((c) => c.status === "closed").length})`],
            ["Incidents (closed)", `${(incidents.data ?? []).length} (${(incidents.data ?? []).filter((c) => c.status === "closed").length})`],
          ]}
        />
        <Section
          title="Operations — audit actions"
          rows={[
            ["Open observations", String(obsRows.filter((o) => o.status !== "closed").length)],
            ["Overdue corrective actions", String(obsRows.filter((o) => o.status === "assigned" && o.target_date && o.target_date < today).length)],
            ["Closed", String(obsRows.filter((o) => o.status === "closed").length)],
          ]}
        />
      </div>
    </>
  );
}
