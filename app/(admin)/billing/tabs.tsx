import Link from "@/components/ui/link";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/card";
import { PAYMENT_METHODS, type PaymentMethod } from "@/config/billing";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { addDays, zonedToUtcIso } from "@/lib/time";
import { formatDate, formatDateTime } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";

const TZ = "Asia/Kolkata";

/** Payment transactions on a day: every receipt with its split methods (Cliniceo "Payment Transactions"). */
export async function PaymentsTab({ branchIds, date, showBranch }: { branchIds: string[]; date: string; showBranch: boolean }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("payments")
    .select("id, receipt_number, amount_paise, received_at, status, invoice_id, invoices(number), patients(full_name, code), branches(code), receiver:staff_profiles!payments_received_by_fkey(full_name), payment_splits(method, amount_paise, txn_ref)")
    .in("branch_id", branchIds)
    .gte("received_at", zonedToUtcIso(date, 0, TZ))
    .lt("received_at", zonedToUtcIso(addDays(date, 1), 0, TZ))
    .order("received_at", { ascending: false });
  return (
    <Card>
      <CardHeader title={`${data?.length ?? 0} payment${data?.length === 1 ? "" : "s"}`} />
      {data?.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-surface-sunken text-left">
              <tr className="eyebrow !text-[11px]">
                <th className="px-5 py-3">Receipt</th>
                <th className="px-5 py-3">Time</th>
                <th className="px-5 py-3">Patient</th>
                {showBranch && <th className="px-5 py-3">Branch</th>}
                <th className="px-5 py-3">Methods</th>
                <th className="px-5 py-3">Against</th>
                <th className="px-5 py-3">By</th>
                <th className="px-5 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.map((p) => {
                const pt = p.patients as { full_name: string; code: string } | null;
                const reversed = p.status === "reversed";
                return (
                  <tr key={p.id} className={reversed ? "opacity-60" : "hover:bg-shell"}>
                    <td className="whitespace-nowrap px-5 py-2.5 font-mono text-xs">{p.receipt_number}</td>
                    <td className="whitespace-nowrap px-5 py-2.5 tabular-nums">{formatDateTime(p.received_at)}</td>
                    <td className="px-5 py-2.5">
                      {pt?.full_name} <span className="font-mono text-[11px] text-text-faint">{pt?.code}</span>
                    </td>
                    {showBranch && <td className="px-5 py-2.5">{(p.branches as { code: string } | null)?.code}</td>}
                    <td className="px-5 py-2.5 text-text-muted">
                      {(p.payment_splits as { method: PaymentMethod; amount_paise: number; txn_ref: string | null }[])
                        .map((s) => `${PAYMENT_METHODS[s.method] ?? s.method} ${formatINR(s.amount_paise, { compact: true })}`)
                        .join(" + ")}
                    </td>
                    <td className="px-5 py-2.5">
                      {p.invoice_id ? (
                        <Link href={`/billing/${p.invoice_id}`} className="font-mono text-xs text-peacock-deep hover:underline">
                          {(p.invoices as { number: string } | null)?.number}
                        </Link>
                      ) : (
                        <Badge tone="gold">Advance → wallet</Badge>
                      )}
                    </td>
                    <td className="px-5 py-2.5 text-text-muted">{(p.receiver as { full_name: string } | null)?.full_name ?? "Online"}</td>
                    <td className="px-5 py-2.5 text-right font-semibold tabular-nums">
                      {reversed ? <span className="line-through">{formatINR(p.amount_paise)}</span> : formatINR(p.amount_paise)}
                      {reversed && <span className="block text-[11px] font-normal text-destructive">reversed</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No payments on this day" />
      )}
    </Card>
  );
}

export async function CreditNotesTab({ branchIds, date }: { branchIds: string[]; date: string }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("credit_notes")
    .select("id, number, note_date, amount_paise, to_wallet_paise, reason, invoice_id, invoices(number), patients(full_name, code)")
    .in("branch_id", branchIds)
    .eq("note_date", date)
    .order("number", { ascending: false });
  return (
    <Card>
      <CardHeader title={`${data?.length ?? 0} credit note${data?.length === 1 ? "" : "s"}`} />
      {data?.length ? (
        <ul className="divide-y divide-border">
          {data.map((c) => (
            <li key={c.id}>
              <Link href={`/billing/credit-notes/${c.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm hover:bg-shell">
                <span className="w-40 font-mono text-xs text-peacock-deep">{c.number}</span>
                <span className="flex-1">
                  {(c.patients as { full_name: string } | null)?.full_name} · against {(c.invoices as { number: string } | null)?.number}
                  <span className="block text-xs text-text-muted">{c.reason}</span>
                </span>
                {c.to_wallet_paise > 0 && <Badge tone="gold">{formatINR(c.to_wallet_paise)} to wallet</Badge>}
                <span className="font-semibold tabular-nums">−{formatINR(c.amount_paise)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No credit notes on this day" />
      )}
    </Card>
  );
}

/** Total collection over a date range: by method, by branch, by staff member (Cliniceo "Total Collection"). */
export async function CollectionTab({ branchIds, from, to }: { branchIds: string[]; from: string; to: string }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("payments")
    .select("amount_paise, invoice_id, branches(code), receiver:staff_profiles!payments_received_by_fkey(full_name), payment_splits(method, amount_paise)")
    .in("branch_id", branchIds)
    .eq("status", "completed")
    .gte("received_at", zonedToUtcIso(from, 0, TZ))
    .lt("received_at", zonedToUtcIso(addDays(to, 1), 0, TZ))
    .limit(20000);
  const rows = data ?? [];
  const total = rows.reduce((s, p) => s + p.amount_paise, 0);
  const advances = rows.filter((p) => !p.invoice_id).reduce((s, p) => s + p.amount_paise, 0);
  const group = (key: (p: (typeof rows)[number]) => string) => {
    const m = new Map<string, number>();
    for (const p of rows) m.set(key(p), (m.get(key(p)) ?? 0) + p.amount_paise);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const byMethod = new Map<string, number>();
  for (const p of rows) for (const s of p.payment_splits as { method: string; amount_paise: number }[]) byMethod.set(s.method, (byMethod.get(s.method) ?? 0) + s.amount_paise);
  const Block = ({ title, entries, label }: { title: string; entries: [string, number][]; label?: (k: string) => string }) => (
    <Card>
      <CardHeader title={title} />
      <ul className="divide-y divide-border text-sm">
        {entries.map(([k, v]) => (
          <li key={k} className="flex items-center gap-3 px-5 py-2">
            <span className="flex-1">{label ? label(k) : k}</span>
            <span className="w-28 text-right tabular-nums">{formatINR(v, { compact: true })}</span>
            <span className="w-12 text-right text-xs text-text-muted">{total ? Math.round((v / total) * 100) : 0}%</span>
          </li>
        ))}
        {!entries.length && <li className="px-5 py-4 text-text-muted">Nothing collected.</li>}
      </ul>
    </Card>
  );
  return (
    <div className="flex flex-col gap-4">
      <form action="/billing" className="flex flex-wrap items-end gap-3 text-sm">
        <input type="hidden" name="tab" value="collection" />
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold">From</span>
          <input type="date" name="from" defaultValue={from} className="h-9 rounded-[var(--radius-control)] border border-border bg-shell px-2" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-semibold">To</span>
          <input type="date" name="to" defaultValue={to} className="h-9 rounded-[var(--radius-control)] border border-border bg-shell px-2" />
        </label>
        <button type="submit" className={buttonClass("secondary", "sm")}>
          Show
        </button>
        <span className="ml-auto text-text-muted">
          {formatDate(from)} – {formatDate(to)}
        </span>
      </form>
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-text-muted">Total collected</p>
          <p className="mt-1 font-figure text-2xl tabular-nums">{formatINR(total)}</p>
          <p className="text-xs text-text-muted">{rows.length} payments</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-text-muted">Against invoices</p>
          <p className="mt-1 font-figure text-2xl tabular-nums">{formatINR(total - advances)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-text-muted">Advances to wallets</p>
          <p className="mt-1 font-figure text-2xl tabular-nums">{formatINR(advances)}</p>
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Block title="By method" entries={[...byMethod.entries()].sort((a, b) => b[1] - a[1])} label={(k) => PAYMENT_METHODS[k as PaymentMethod] ?? k} />
        <Block title="By branch" entries={group((p) => (p.branches as { code: string } | null)?.code ?? "—")} />
        <Block title="By staff" entries={group((p) => (p.receiver as { full_name: string } | null)?.full_name ?? "Online (Razorpay)")} />
      </div>
    </div>
  );
}

/** EMI plans: every active plan in reach with its next instalment; overdue first. Closed plans from the last 90 days follow. */
export async function EmiTab({ branchIds, showBranch }: { branchIds: string[]; showBranch: boolean }) {
  const supabase = await createClient();
  const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
  const { data } = await supabase
    .from("emi_plans")
    .select("id, invoice_id, provider, reference_no, financed_paise, emi_paise, tenure_months, status, created_at, invoices(number), patients(id, full_name, code, phone), branches(code), emi_installments(seq, due_date, amount_paise, status)")
    .in("branch_id", branchIds)
    .neq("status", "cancelled")
    .order("created_at", { ascending: false })
    .limit(300);
  const rows = (data ?? []).map((p) => {
    const inst = [...((p.emi_installments ?? []) as { seq: number; due_date: string; amount_paise: number; status: string }[])].sort((a, b) => a.seq - b.seq);
    const open = inst.filter((i) => i.status === "due" || i.status === "missed");
    const overdue = open.filter((i) => i.due_date < today);
    const settled = inst.length - open.length;
    return { p, next: open[0] ?? null, overdue, settled, total: inst.length, outstanding: open.reduce((s, i) => s + i.amount_paise, 0) };
  });
  rows.sort((a, b) => (b.overdue.length > 0 ? 1 : 0) - (a.overdue.length > 0 ? 1 : 0) || (a.next?.due_date ?? "9999").localeCompare(b.next?.due_date ?? "9999"));
  const active = rows.filter((r) => r.p.status === "active");
  const overdueCount = active.filter((r) => r.overdue.length > 0).length;
  const outstanding = active.reduce((s, r) => s + r.outstanding, 0);
  return (
    <Card>
      <CardHeader
        title={`${active.length} active EMI plan${active.length === 1 ? "" : "s"}`}
        eyebrow={`${formatINR(outstanding)} still to be repaid to providers${overdueCount ? ` · ${overdueCount} with an overdue instalment` : ""}`}
      />
      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-surface-sunken text-left">
              <tr className="eyebrow !text-[11px]">
                <th className="px-5 py-3">Patient</th>
                {showBranch && <th className="px-5 py-3">Branch</th>}
                <th className="px-5 py-3">Provider · loan no.</th>
                <th className="px-5 py-3">Invoice</th>
                <th className="px-5 py-3">Next instalment</th>
                <th className="px-5 py-3">Progress</th>
                <th className="px-5 py-3 text-right">Outstanding</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map(({ p, next, overdue, settled, total, outstanding: left }) => {
                const pt = p.patients as { id: string; full_name: string; code: string } | null;
                return (
                  <tr key={p.id} className={p.status === "active" ? "hover:bg-shell" : "opacity-60"}>
                    <td className="px-5 py-2.5">
                      {pt ? (
                        <Link href={`/patients/${pt.id}?tab=billing`} className="hover:underline">
                          {pt.full_name}
                        </Link>
                      ) : (
                        "—"
                      )}{" "}
                      <span className="font-mono text-[11px] text-text-faint">{pt?.code}</span>
                    </td>
                    {showBranch && <td className="px-5 py-2.5">{(p.branches as { code: string } | null)?.code}</td>}
                    <td className="px-5 py-2.5">
                      {p.provider} <span className="font-mono text-xs text-text-muted">{p.reference_no}</span>
                    </td>
                    <td className="px-5 py-2.5">
                      <Link href={`/billing/${p.invoice_id}`} className="font-mono text-xs text-peacock-deep hover:underline">
                        {(p.invoices as { number: string } | null)?.number ?? "Open"}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-5 py-2.5">
                      {p.status !== "active" ? (
                        <Badge tone="neutral">Closed</Badge>
                      ) : next ? (
                        <span className="flex items-center gap-2">
                          <span className="tabular-nums">{formatDate(next.due_date)}</span>
                          <span className="tabular-nums text-text-muted">{formatINR(next.amount_paise)}</span>
                          {overdue.length > 0 && <Badge tone="danger">{overdue.length} overdue</Badge>}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-5 py-2.5 tabular-nums text-text-muted">
                      {settled}/{total}
                    </td>
                    <td className="px-5 py-2.5 text-right tabular-nums">{formatINR(left)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="No EMI plans">Record a payment with the EMI method on an invoice to set one up.</EmptyState>
      )}
    </Card>
  );
}
