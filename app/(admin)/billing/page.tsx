import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { ChevronLeft, ChevronRight, FilePlus2, Lock } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { INVOICE_STATUSES, PAYMENT_METHODS, type InvoiceStatus, type PaymentMethod } from "@/config/billing";
import { can, requirePermission } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { addDays, zonedToUtcIso, zonedToday } from "@/lib/time";
import { cn } from "@/lib/utils";
import { CloseDayButton } from "./close-day";
import { DayClosePanel } from "./day-close-panel";
import { CollectionTab, CreditNotesTab, EmiTab, PaymentsTab } from "./tabs";

export const metadata: Metadata = { title: "Billing" };

const FILTERS = [
  { key: "", label: "All" },
  { key: "due", label: "Due" },
  { key: "paid", label: "Paid" },
  { key: "void", label: "Void" },
] as const;

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ date?: string; status?: string; tab?: string; from?: string; to?: string }> }) {
  const ctx = await requirePermission("billing", "view");
  const sp = await searchParams;
  const supabase = await createClient();
  const branch = ctx.activeBranch;
  const branchIds = branch ? [branch.id] : ctx.branches.map((b) => b.id);
  const tz = "Asia/Kolkata"; // all three branches are in India; per-branch tz is applied inside the database
  const today = zonedToday(tz);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : today;
  const status = FILTERS.some((f) => f.key === sp.status) ? sp.status! : "";
  const tab = (["invoices", "payments", "credit_notes", "collection", "emi"] as const).find((t) => t === sp.tab) ?? "invoices";
  const isDate = (v?: string) => !!v && /^d{4}-d{2}-d{2}$/.test(v);
  const rangeFrom = isDate(sp.from) ? sp.from! : `${today.slice(0, 8)}01`;
  const rangeTo = isDate(sp.to) ? sp.to! : today;

  let q = supabase
    .from("invoices")
    .select("id, number, invoice_date, status, total_paise, amount_paid_paise, balance_paise, revenue_source, patients(full_name, code), branches(code)")
    .in("branch_id", branchIds)
    .eq("invoice_date", date)
    .order("number", { ascending: false });
  if (status === "due") q = q.in("status", ["unpaid", "partial"]);
  else if (status) q = q.eq("status", status);

  const [{ data: invoices }, { data: payments }, { data: closures }, { data: outstanding }] = await Promise.all([
    q,
    supabase
      .from("payments")
      .select("amount_paise, invoice_id, payment_splits(method, amount_paise)")
      .in("branch_id", branchIds)
      .eq("status", "completed")
      .gte("received_at", zonedToUtcIso(date, 0, tz))
      .lt("received_at", zonedToUtcIso(addDays(date, 1), 0, tz)),
    supabase.from("day_closures").select("branch_id, closed_at, staff_profiles(full_name)").in("branch_id", branchIds).eq("day", date),
    supabase.from("invoices").select("balance_paise").in("branch_id", branchIds).in("status", ["unpaid", "partial"]),
  ]);

  const dayInvoices = (invoices ?? []).filter((i) => i.status !== "void");
  const invoiced = dayInvoices.reduce((s, i) => s + i.total_paise, 0);
  const collected = (payments ?? []).reduce((s, p) => s + p.amount_paise, 0);
  const advances = (payments ?? []).filter((p) => !p.invoice_id).reduce((s, p) => s + p.amount_paise, 0);
  const byMethod = new Map<string, number>();
  for (const p of payments ?? []) for (const s of p.payment_splits as { method: string; amount_paise: number }[]) byMethod.set(s.method, (byMethod.get(s.method) ?? 0) + s.amount_paise);
  const due = (outstanding ?? []).reduce((s, i) => s + i.balance_paise, 0);
  const closed = branch ? (closures ?? []).find((c) => c.branch_id === branch.id) : null;
  // Daily financial closure (Accountant SOP 7.3) for the branch & day being viewed.
  const closure =
    branch && !closed && date <= today && can(ctx, "billing", "edit")
      ? await Promise.all([
          supabase.rpc("day_close_figures", { p_branch: branch.id, p_day: date }),
          supabase.from("unbilled_visits").select("id, starts_at, patients(full_name)").eq("branch_id", branch.id).eq("visit_date", date),
          supabase.from("day_close_checks").select("prepared_at, difference_paise, cash_handed_to, staff_profiles(full_name)").eq("branch_id", branch.id).eq("day", date).maybeSingle(),
          supabase
            .from("appointments")
            .select("id, starts_at, status, patients(full_name), guest_name")
            .eq("branch_id", branch.id)
            .in("status", ["checked_in", "engaged"])
            .gte("starts_at", zonedToUtcIso(date, 0, "Asia/Kolkata"))
            .lt("starts_at", zonedToUtcIso(addDays(date, 1), 0, "Asia/Kolkata")),
        ])
      : null;
  const fig = (closure?.[0].data ?? null) as Record<string, unknown> | null;

  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ date, status, tab: tab === "invoices" ? "" : tab, ...patch });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/billing?${p}`;
  };
  const heading = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <>
      <PageHeader
        eyebrow={`${branch ? branch.name : "All branches"} · ${heading}`}
        title="Billing"
        actions={
          can(ctx, "billing", "create") && (
            <Link href="/billing/new" className={buttonClass()}>
              <FilePlus2 className="size-4" aria-hidden /> New invoice
            </Link>
          )
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Invoiced" value={formatINR(invoiced)} sub={`${dayInvoices.length} invoice${dayInvoices.length === 1 ? "" : "s"}`} />
        <Kpi label="Collected" value={formatINR(collected)} sub={advances ? `incl. ${formatINR(advances)} advances` : "all methods"} />
        <Kpi label="Outstanding (all dates)" value={formatINR(due)} sub={`${outstanding?.length ?? 0} open invoice${outstanding?.length === 1 ? "" : "s"}`} tone={due > 0 ? "warn" : undefined} />
        <Card className="p-4">
          <p className="text-xs text-text-muted">Collections by method</p>
          {byMethod.size ? (
            <ul className="mt-1 text-sm">
              {[...byMethod.entries()].map(([m, v]) => (
                <li key={m} className="flex justify-between">
                  <span>{PAYMENT_METHODS[m as PaymentMethod] ?? m}</span>
                  <span className="tabular-nums">{formatINR(v)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-text-muted">Nothing yet</p>
          )}
        </Card>
      </div>

      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="flex items-center gap-1">
          <Link href={href({ date: addDays(date, -1) })} className={buttonClass("ghost", "sm")} aria-label="Previous day">
            <ChevronLeft className="size-4" aria-hidden />
          </Link>
          <Link href={href({ date: today })} className={buttonClass("secondary", "sm")}>
            Today
          </Link>
          <Link href={href({ date: addDays(date, 1) })} className={buttonClass("ghost", "sm")} aria-label="Next day">
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
        <form action="/billing" className="flex items-center gap-2">
          <input type="date" name="date" defaultValue={date} aria-label="Go to date" className="h-8 rounded-[var(--radius-control)] border border-border bg-shell px-2 text-sm" />
          <button type="submit" className={buttonClass("ghost", "sm")}>
            Go
          </button>
        </form>
        <div className="flex rounded-full bg-surface-sunken p-1 text-sm">
          {FILTERS.map((f) => (
            <Link key={f.key} href={href({ status: f.key })} className={cn("rounded-full px-3.5 py-1 font-semibold", status === f.key ? "bg-surface text-text shadow-sm" : "text-text-muted")}>
              {f.label}
            </Link>
          ))}
        </div>
        <div className="ml-auto">
          {branch ? (
            closed ? (
              <span className="inline-flex items-center gap-1.5 text-sm text-text-muted">
                <Lock className="size-4" aria-hidden /> Day closed{(closed.staff_profiles as { full_name: string } | null) ? ` by ${(closed.staff_profiles as { full_name: string }).full_name}` : ""}
              </span>
            ) : (
              can(ctx, "billing", "approve") && date <= today && <CloseDayButton branchId={branch.id} day={date} collected={formatINR(collected)} />
            )
          ) : (
            <span className="text-xs text-text-muted">Pick a branch to close its day</span>
          )}
        </div>
      </Card>

      {branch && closure && fig && (
        <DayClosePanel
          branchId={branch.id}
          day={date}
          figures={{
            byMethod: (fig.by_method ?? {}) as Record<string, number>,
            invoices: Number(fig.invoices ?? 0),
            invoicedPaise: Number(fig.invoiced_paise ?? 0),
            discountPaise: Number(fig.discount_paise ?? 0),
            voided: Number(fig.voided ?? 0),
            creditNotesPaise: Number(fig.credit_notes_paise ?? 0),
            reversedPayments: Number(fig.reversed_payments ?? 0),
            packageSalesPaise: Number(fig.package_sales_paise ?? 0),
            sessionsDone: Number(fig.sessions_done ?? 0),
            pendingPaise: Number(fig.pending_paise ?? 0),
          }}
          unbilled={(closure[1].data ?? []).map((u) => ({
            id: u.id!,
            patient: (u.patients as { full_name: string } | null)?.full_name ?? "Patient",
            time: new Date(u.starts_at!).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }),
          }))}
          openVisits={(closure[3].data ?? []).map((u) => ({
            id: u.id,
            patient: (u.patients as { full_name: string } | null)?.full_name ?? u.guest_name ?? "Patient",
            time: new Date(u.starts_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }),
            status: u.status,
          }))}
          prepared={
            closure[2].data
              ? {
                  by: (closure[2].data.staff_profiles as { full_name: string } | null)?.full_name ?? "",
                  at: new Date(closure[2].data.prepared_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }),
                  difference: closure[2].data.difference_paise ?? 0,
                  handedTo: closure[2].data.cash_handed_to,
                }
              : null
          }
          canWaive={can(ctx, "billing", "approve")}
        />
      )}

      <div className="mb-4 flex flex-wrap gap-1 rounded-full bg-surface-sunken p-1 text-sm sm:w-fit">
        {(
          [
            ["invoices", "Invoices"],
            ["payments", "Payment transactions"],
            ["credit_notes", "Credit notes"],
            ["collection", "Total collection"],
            ["emi", "EMI"],
          ] as const
        ).map(([k, l]) => (
          <Link key={k} href={href({ tab: k === "invoices" ? "" : k })} className={cn("rounded-full px-3.5 py-1 font-semibold", tab === k ? "bg-surface text-text shadow-sm" : "text-text-muted")}>
            {l}
          </Link>
        ))}
      </div>
      {tab === "invoices" && (
      <Card>
        <CardHeader title={`${invoices?.length ?? 0} invoice${invoices?.length === 1 ? "" : "s"}`} />
        {invoices && invoices.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-sunken text-left">
                <tr className="eyebrow !text-[11px]">
                  <th className="px-5 py-3">Number</th>
                  <th className="px-5 py-3">Patient</th>
                  {!branch && <th className="px-5 py-3">Branch</th>}
                  <th className="px-5 py-3">Source</th>
                  <th className="px-5 py-3 text-right">Total</th>
                  <th className="px-5 py-3 text-right">Balance</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {invoices.map((i) => {
                  const st = INVOICE_STATUSES[i.status as InvoiceStatus];
                  const p = i.patients as { full_name: string; code: string } | null;
                  return (
                    <tr key={i.id} className="hover:bg-shell">
                      <td className="whitespace-nowrap px-5 py-2.5">
                        <Link href={`/billing/${i.id}`} className="font-mono text-xs font-semibold text-peacock-deep hover:underline">
                          {i.number}
                        </Link>
                      </td>
                      <td className="px-5 py-2.5">
                        <span className="font-semibold text-text">{p?.full_name}</span> <span className="font-mono text-[11px] text-text-faint">{p?.code}</span>
                      </td>
                      {!branch && <td className="px-5 py-2.5">{(i.branches as { code: string } | null)?.code}</td>}
                      <td className="px-5 py-2.5 text-text-muted">{i.revenue_source}</td>
                      <td className="px-5 py-2.5 text-right tabular-nums">{formatINR(i.total_paise)}</td>
                      <td className={cn("px-5 py-2.5 text-right tabular-nums", i.balance_paise > 0 && i.status !== "void" && "font-semibold text-destructive")}>
                        {i.status === "void" ? "—" : formatINR(i.balance_paise)}
                      </td>
                      <td className="px-5 py-2.5">
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No invoices on this day">Create one from New invoice, a patient&apos;s Billing tab, or an appointment.</EmptyState>
        )}
      </Card>
      )}
      {tab === "payments" && <PaymentsTab branchIds={branchIds} date={date} showBranch={!branch} />}
      {tab === "credit_notes" && <CreditNotesTab branchIds={branchIds} date={date} />}
      {tab === "collection" && <CollectionTab branchIds={branchIds} from={rangeFrom} to={rangeTo} />}
      {tab === "emi" && <EmiTab branchIds={branchIds} showBranch={!branch} />}

      {can(ctx, "billing", "export") && (
        <Card className="mt-5">
          <CardHeader eyebrow={branch ? branch.name : "All your branches"} title="Exports for the accountant" />
          <form action="/billing/export" method="get" className="flex flex-wrap items-end gap-3 p-5 text-sm">
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-text">Report</span>
              <select name="kind" className="h-9 rounded-[var(--radius-control)] border border-border bg-shell px-2">
                <option value="invoices">Invoice register</option>
                <option value="items">Invoice lines (product/service detail)</option>
                <option value="gst">GST rate-wise summary (GSTR-1 B2C)</option>
                <option value="sac">SAC/HSN summary</option>
                <option value="credit_notes">Credit notes</option>
                <option value="collections">Collections by method</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-text">From</span>
              <input type="date" name="from" defaultValue={`${date.slice(0, 8)}01`} className="h-9 rounded-[var(--radius-control)] border border-border bg-shell px-2" />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-xs font-semibold text-text">To</span>
              <input type="date" name="to" defaultValue={date} className="h-9 rounded-[var(--radius-control)] border border-border bg-shell px-2" />
            </label>
            <button type="submit" className={buttonClass("secondary", "sm", "h-9")}>
              Download CSV
            </button>
          </form>
        </Card>
      )}
    </>
  );
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "warn" }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-text-muted">{label}</p>
      <p className={cn("mt-1 font-figure text-2xl tabular-nums", tone === "warn" ? "text-status-scheduled" : "text-text")}>{value}</p>
      <p className="text-xs text-text-muted">{sub}</p>
    </Card>
  );
}
