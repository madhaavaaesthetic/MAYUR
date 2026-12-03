import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { zonedToday } from "@/lib/time";
import { formatDate } from "@/lib/utils";
import { BackLink } from "@/components/ui/back-link";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Daily branch report" };

/** Daily Branch Performance Report (SOP 13.1) — the 8 SOP figures for one branch and day. */
export default async function DailyReportPage({ searchParams }: { searchParams: Promise<{ branch?: string; date?: string }> }) {
  // Same gate as the Reports menu (the page used to open for anyone who typed the address).
  const ctx = await requirePermission("reports", "view");
  const sp = await searchParams;
  const branch = ctx.branches.find((b) => b.id === sp.branch) ?? ctx.activeBranch ?? ctx.branches[0];
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : zonedToday("Asia/Kolkata");
  if (!branch) return <EmptyState title="No branch" />;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("daily_branch_report", { p_branch: branch.id, p_day: date });
  if (error) return <EmptyState title="You can't see branch reports">Ask the Center Head or an admin.</EmptyState>;
  const r = (data ?? {}) as Record<string, number | null>;
  const tiles: [string, string, string][] = [
    ["Patient footfall", String(r.footfall ?? 0), "Patients who visited"],
    ["Consultations", String(r.consultations ?? 0), "Consultations completed"],
    ["Treatments", String(r.treatments ?? 0), "Procedures performed (treatment records)"],
    ["Enquiries", String(r.enquiries ?? 0), `New enquiries / holds · ${r.new_patients ?? 0} new patients registered`],
    ["Conversions", String(r.conversions ?? 0), "Visits converted to billed services or packages"],
    ["Collections", formatINR(Number(r.collections_paise ?? 0)), `Invoiced ${formatINR(Number(r.invoiced_paise ?? 0))}`],
    ["Follow-ups", `${r.follow_ups_done ?? 0} done`, `${r.follow_ups_pending ?? 0} pending`],
    ["Complaints & incidents", `${r.complaints ?? 0} · ${r.incidents ?? 0}`, r.feedback_avg != null ? `Feedback today ${r.feedback_avg}/5` : "No feedback today"],
  ];
  return (
    <>
      <PageHeader
        eyebrow={`Daily Branch Performance Report · ${branch.name}`}
        title={formatDate(date)}
        back={<BackLink href="/reports">Reports</BackLink>}
      />
      <Card className="mb-5 flex flex-wrap items-end gap-3 p-4">
        <form action="/reports/daily" className="flex flex-wrap items-end gap-2 text-sm">
          <select name="branch" defaultValue={branch.id} className="h-9 rounded-[var(--radius-control)] border border-border bg-shell px-2">
            {ctx.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <input type="date" name="date" defaultValue={date} className="h-9 rounded-[var(--radius-control)] border border-border bg-shell px-2" />
          <button type="submit" className={buttonClass("secondary", "sm")}>
            Show
          </button>
        </form>
        <p className="ml-auto text-xs text-text-muted">Sent to Central Management automatically when the day is closed (SOP 13.1).</p>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map(([label, value, sub]) => (
          <Card key={label} className="p-4">
            <p className="text-xs text-text-muted">{label}</p>
            <p className="mt-1 font-figure text-2xl tabular-nums text-peacock">{value}</p>
            <p className="text-xs text-text-muted">{sub}</p>
          </Card>
        ))}
      </div>
    </>
  );
}
