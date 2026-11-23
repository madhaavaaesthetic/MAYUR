import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { addDays, zonedToUtcIso, zonedToday } from "@/lib/time";
import { cn, formatDate } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Financial summary" };

const PRESETS = [
  { key: "7d", label: "Last 7 days", days: 7 },
  { key: "month", label: "This month", days: 0 },
  { key: "90d", label: "Last 90 days", days: 90 },
  { key: "365d", label: "Last 365 days", days: 365 },
] as const;
const KIND_LABEL: Record<string, string> = { service: "Services", package: "Packages", consultation: "Consultations", product: "Products", other: "Other" };
const KIND_COLOR: Record<string, string> = { service: "#0a4db3", package: "#7c3aed", consultation: "#12a39a", product: "#24a95a", other: "#9ca3af" };

/** TrueAtoms-style financial summary: revenue, paid, pending, split by stream, branch and source. */
export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const ctx = await requirePermission("reports", "view");
  const sp = await searchParams;
  const today = zonedToday("Asia/Kolkata");
  const isDate = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
  const preset = PRESETS.find((p) => p.key === sp.range);
  const custom = isDate(sp.from) && isDate(sp.to);
  const from = custom ? sp.from! : preset && preset.days ? addDays(today, -(preset.days - 1)) : `${today.slice(0, 8)}01`;
  const to = custom ? sp.to! : today;
  const active = custom ? "custom" : preset?.key ?? "month";

  if (!can(ctx, "billing", "view")) {
    return (
      <>
        <PageHeader
          eyebrow="Reports"
          title="Financial summary"
          actions={
            <Link href="/reports/library" className={buttonClass("secondary", "sm")}>
              Report library
            </Link>
          }
        />
        <Card>
          <EmptyState title="Financial figures need billing access">Ask an admin if you should see revenue and collections.</EmptyState>
        </Card>
      </>
    );
  }

  const branchIds = ctx.activeBranch ? [ctx.activeBranch.id] : ctx.branches.map((b) => b.id);
  const supabase = await createClient();
  const [{ data: invoices }, { data: lines }, { data: credits }, { data: payments }] = await Promise.all([
    supabase.from("invoices").select("total_paise, amount_paid_paise, credited_paise, balance_paise, revenue_source, branches(code)").in("branch_id", branchIds).neq("status", "void").gte("invoice_date", from).lte("invoice_date", to).limit(20000),
    supabase
      .from("invoice_items")
      .select("kind, description, total_paise, invoices!inner(branch_id, invoice_date, status)")
      .in("invoices.branch_id", branchIds)
      .gte("invoices.invoice_date", from)
      .lte("invoices.invoice_date", to)
      .neq("invoices.status", "void")
      .limit(50000),
    supabase.from("credit_notes").select("amount_paise").in("branch_id", branchIds).gte("note_date", from).lte("note_date", to),
    supabase.from("payments").select("amount_paise").in("branch_id", branchIds).eq("status", "completed").gte("received_at", zonedToUtcIso(from, 0, "Asia/Kolkata")).lt("received_at", zonedToUtcIso(addDays(to, 1), 0, "Asia/Kolkata")),
  ]);

  const inv = invoices ?? [];
  const revenue = inv.reduce((s, i) => s + i.total_paise - i.credited_paise, 0);
  const paid = inv.reduce((s, i) => s + i.amount_paid_paise, 0);
  const pending = inv.reduce((s, i) => s + Math.max(0, i.balance_paise), 0);
  const collected = (payments ?? []).reduce((s, p) => s + p.amount_paise, 0);
  const credited = (credits ?? []).reduce((s, c) => s + c.amount_paise, 0);
  const byKind = new Map<string, number>();
  const byItem = new Map<string, number>();
  for (const l of lines ?? []) {
    byKind.set(l.kind, (byKind.get(l.kind) ?? 0) + l.total_paise);
    byItem.set(l.description, (byItem.get(l.description) ?? 0) + l.total_paise);
  }
  const kindTotal = [...byKind.values()].reduce((a, b) => a + b, 0);
  const group = (key: (i: (typeof inv)[number]) => string) => {
    const m = new Map<string, number>();
    for (const i of inv) m.set(key(i), (m.get(key(i)) ?? 0) + i.total_paise - i.credited_paise);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const pct = (v: number, t: number) => (t ? Math.round((v / t) * 1000) / 10 : 0);
  // Donut: conic-gradient segments by revenue stream.
  let acc = 0;
  const donut = [...byKind.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => {
      const startDeg = (acc / (kindTotal || 1)) * 360;
      acc += v;
      return `${KIND_COLOR[k] ?? "#9ca3af"} ${startDeg}deg ${(acc / (kindTotal || 1)) * 360}deg`;
    })
    .join(", ");

  const Bars = ({ title, entries }: { title: string; entries: [string, number][] }) => {
    const max = Math.max(1, ...entries.map((e) => e[1]));
    return (
      <Card>
        <CardHeader title={title} />
        <ul className="flex flex-col gap-2.5 p-5 text-sm">
          {entries.slice(0, 10).map(([k, v]) => (
            <li key={k}>
              <div className="flex justify-between gap-3">
                <span className="truncate">{k}</span>
                <span className="shrink-0 tabular-nums">{formatINR(v, { compact: true })}</span>
              </div>
              <div className="mt-1 h-2 rounded-full bg-surface-sunken">
                <div className="h-2 rounded-full bg-peacock" style={{ width: `${(v / max) * 100}%` }} />
              </div>
            </li>
          ))}
          {!entries.length && <li className="text-text-muted">No sales in this period.</li>}
        </ul>
      </Card>
    );
  };

  return (
    <>
      <PageHeader
        eyebrow={`Reports · ${ctx.activeBranch ? ctx.activeBranch.name : "All your branches"}`}
        title="Financial summary"
        actions={
          <span className="flex flex-wrap gap-2">
            <Link href="/reports/library" className={buttonClass("secondary", "sm")}>Report library</Link>
            <Link href="/reports/daily" className={buttonClass("secondary", "sm")}>Daily branch report</Link>
            <Link href="/reports/monthly" className={buttonClass("secondary", "sm")}>Monthly summary</Link>
          </span>
        }
      />
      <Card className="mb-5 flex flex-wrap items-end gap-3 p-4">
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <Link key={p.key} href={`/reports?range=${p.key}`} className={cn("rounded-full px-3.5 py-1.5 text-sm font-semibold", active === p.key ? "bg-peacock text-white" : "bg-surface-sunken text-text-muted")}>
              {p.label}
            </Link>
          ))}
        </div>
        <form action="/reports" className="ml-auto flex flex-wrap items-end gap-2 text-sm">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">From</span>
            <input type="date" name="from" defaultValue={from} className="h-9 rounded-[var(--radius-control)] border border-border bg-shell px-2" />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">To</span>
            <input type="date" name="to" defaultValue={to} className="h-9 rounded-[var(--radius-control)] border border-border bg-shell px-2" />
          </label>
          <button type="submit" className={buttonClass("secondary", "sm")}>
            Apply
          </button>
        </form>
        <p className="w-full text-xs text-text-muted">
          {formatDate(from)} – {formatDate(to)} · {inv.length} invoice{inv.length === 1 ? "" : "s"}
        </p>
      </Card>

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total revenue", value: revenue, sub: "Invoiced, after credit notes", color: "text-peacock" },
          { label: "Total paid", value: paid, sub: "Paid against these invoices", color: "text-status-completed" },
          { label: "Total pending", value: pending, sub: "Still due on these invoices", color: "text-status-no-show" },
          { label: "Collected in period", value: collected, sub: `Incl. advances · credit notes ${formatINR(credited, { compact: true })}`, color: "text-text" },
        ].map((k) => (
          <Card key={k.label} className="p-4">
            <p className="text-xs text-text-muted">{k.label}</p>
            <p className={cn("mt-1 font-figure text-2xl tabular-nums", k.color)}>{formatINR(k.value)}</p>
            <p className="text-xs text-text-muted">{k.sub}</p>
          </Card>
        ))}
      </div>

      <div className="mb-5 grid gap-4 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader title="Revenue by stream" />
          <div className="flex flex-wrap items-center gap-6 p-5">
            <div className="relative size-40 shrink-0 rounded-full" style={{ background: kindTotal ? `conic-gradient(${donut})` : "var(--color-surface-sunken)" }} aria-hidden>
              <div className="absolute inset-6 grid place-items-center rounded-full bg-surface text-center">
                <span>
                  <span className="block font-figure text-xl tabular-nums">{lines?.length ?? 0}</span>
                  <span className="text-[11px] text-text-muted">lines sold</span>
                </span>
              </div>
            </div>
            <ul className="flex flex-1 flex-col gap-2 text-sm">
              {[...byKind.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(([k, v]) => (
                  <li key={k} className="flex items-center gap-2">
                    <span className="size-3 rounded-sm" style={{ background: KIND_COLOR[k] ?? "#9ca3af" }} />
                    <span className="flex-1">{KIND_LABEL[k] ?? k}</span>
                    <span className="tabular-nums">{formatINR(v, { compact: true })}</span>
                    <span className="w-12 text-right text-xs text-text-muted">{pct(v, kindTotal)}%</span>
                  </li>
                ))}
              {!byKind.size && <li className="text-text-muted">No sales in this period.</li>}
            </ul>
          </div>
        </Card>
        <Bars title="Top procedures & products" entries={[...byItem.entries()].sort((a, b) => b[1] - a[1])} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Bars title="By branch" entries={group((i) => (i.branches as { code: string } | null)?.code ?? "—")} />
        <Bars title="By revenue source" entries={group((i) => i.revenue_source)} />
      </div>
    </>
  );
}
