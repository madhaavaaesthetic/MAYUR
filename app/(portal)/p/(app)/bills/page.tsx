import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { ChevronRight } from "lucide-react";
import { EMI_INSTALMENT_STATUS, type EmiInstalmentStatus } from "@/config/billing";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { razorpayConfigured } from "@/lib/integrations/razorpay";
import { formatINR } from "@/lib/money";
import { requirePatient } from "@/lib/portal";
import { createAdminClient } from "@/lib/supabase/admin";
import { PayBillButton } from "../../pay-button";
import type { MyRecord } from "../page";

export const metadata: Metadata = { title: "Bills & payments" };

const BILL: Record<string, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  paid: { label: "Paid", tone: "success" },
  partial: { label: "Part paid", tone: "warning" },
  unpaid: { label: "Due", tone: "danger" },
};
const d = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: iso.length === 10 ? "UTC" : "Asia/Kolkata" });

export default async function BillsPage() {
  const me = await requirePatient();
  const admin = createAdminClient();
  const [{ data }, { data: payments }, { data: ledger }, { data: emis }] = await Promise.all([
    me.supabase.rpc("portal_my_record"),
    me.supabase.from("payments").select("id, receipt_number, amount_paise, received_at, status").eq("patient_id", me.patientId).order("received_at", { ascending: false }).limit(50),
    // The wallet ledger isn't exposed to patients through RLS; read it for this patient only.
    admin.from("wallet_transactions").select("id, kind, amount_paise, remarks, created_at").eq("patient_id", me.patientId).order("created_at", { ascending: false }).limit(50),
    admin
      .from("emi_plans")
      .select("id, invoice_id, provider, reference_no, financed_paise, tenure_months, emi_paise, status, invoices(number), emi_installments(id, seq, due_date, amount_paise, status, paid_on)")
      .eq("patient_id", me.patientId)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false }),
  ]);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const record = data as MyRecord | null;
  const invoices = record?.invoices ?? [];
  const due = invoices.reduce((s, i) => s + Math.max(0, i.balance_paise), 0);
  const online = razorpayConfigured();
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Card className="p-4">
          <p className="text-xs text-text-muted">Outstanding</p>
          <p className={`mt-1 font-figure text-2xl tabular-nums ${due > 0 ? "text-destructive" : ""}`}>{formatINR(due)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-text-muted">Wallet / advance</p>
          <p className="mt-1 font-figure text-2xl tabular-nums">{formatINR(record?.wallet_paise ?? 0)}</p>
        </Card>
      </div>
      {(emis ?? []).map((p) => {
        const inst = [...(p.emi_installments ?? [])].sort((a, b) => a.seq - b.seq);
        const next = inst.find((i) => i.status === "due" || i.status === "missed");
        const paid = inst.filter((i) => i.status === "paid" || i.status === "waived").length;
        const overdue = inst.filter((i) => (i.status === "due" || i.status === "missed") && i.due_date < today);
        return (
          <Card key={p.id} className="border-primary/30">
            <CardHeader
              eyebrow={`EMI · ${p.provider}`}
              title={p.status === "closed" ? "EMI completed" : next ? `Next instalment ${formatINR(next.amount_paise)} on ${d(next.due_date)}` : "EMI"}
            />
            <div className="px-5 pb-4 text-sm">
              <p className="text-text-muted">
                {formatINR(p.emi_paise)} × {p.tenure_months} months · Loan no. <span className="font-mono text-text">{p.reference_no}</span>
                {(p.invoices as { number: string } | null)?.number ? <> · Invoice <Link href={`/p/invoice/${p.invoice_id}`} className="font-mono text-primary hover:underline">{(p.invoices as { number: string }).number}</Link></> : null}
              </p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface-sunken" role="progressbar" aria-valuemin={0} aria-valuemax={inst.length} aria-valuenow={paid} aria-label="Instalments paid">
                <div className="h-full rounded-full bg-primary" style={{ width: `${inst.length ? (paid / inst.length) * 100 : 0}%` }} />
              </div>
              <p className="mt-1 text-xs text-text-muted">
                {paid} of {inst.length} instalments paid
                {overdue.length > 0 && <span className="font-semibold text-destructive"> · {overdue.length} overdue</span>}
              </p>
              {overdue.length > 0 && (
                <p className="mt-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  Please pay the overdue instalment through {p.provider} to avoid late fees. Already paid? It shows here once {p.provider} confirms it to the clinic.
                </p>
              )}
              <details className="mt-3">
                <summary className="cursor-pointer text-xs font-semibold text-primary">Full schedule</summary>
                <ul className="mt-2 divide-y divide-border rounded-lg border border-border text-xs">
                  {inst.map((i) => {
                    const late = (i.status === "due" || i.status === "missed") && i.due_date < today;
                    const st = EMI_INSTALMENT_STATUS[i.status as EmiInstalmentStatus];
                    return (
                      <li key={i.id} className="flex items-center justify-between gap-3 px-3 py-2">
                        <span>
                          #{i.seq} · {d(i.due_date)}
                        </span>
                        <span className="flex items-center gap-2">
                          <span className="tabular-nums">{formatINR(i.amount_paise)}</span>
                          <Badge tone={late ? "danger" : st?.tone ?? "neutral"}>{late ? "Overdue" : st?.label ?? i.status}</Badge>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </details>
            </div>
          </Card>
        );
      })}
      <Card>
        <CardHeader eyebrow="Billing" title="My bills" />
        {invoices.length ? (
          <ul className="divide-y divide-border">
            {invoices.map((b) => {
              const credited = b.credited_paise >= b.total_paise && b.credited_paise > 0;
              const st = credited ? { label: "Credited", tone: "neutral" as const } : BILL[b.status] ?? { label: b.status, tone: "neutral" as const };
              return (
                <li key={b.id} className="flex items-start justify-between gap-3 px-5 py-4">
                  <div className="min-w-0">
                    <Link href={`/p/invoice/${b.id}`} className="group inline-flex items-center gap-1 font-semibold hover:text-primary">
                      {formatINR(b.total_paise)} <span className="font-normal text-text-muted">· {d(b.date)}</span>
                      <ChevronRight className="size-4 text-text-faint group-hover:text-primary" aria-hidden />
                    </Link>
                    <p className="mt-0.5 truncate text-sm">{b.items.join(", ")}</p>
                    <p className="mt-0.5 text-xs text-text-muted">
                      {b.branch} · <span className="font-mono">{b.number}</span>
                      {b.balance_paise > 0 && <span className="font-semibold text-destructive"> · {formatINR(b.balance_paise)} due</span>}
                    </p>
                    {b.balance_paise >= 100 && <PayBillButton invoiceId={b.id} amountPaise={b.balance_paise} enabled={online} />}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-2">
                    <Badge tone={st.tone}>{st.label}</Badge>
                    <Link href={`/p/invoice/${b.id}`} className="text-xs font-semibold text-primary hover:underline">
                      View invoice
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-5 pb-4 text-sm text-text-muted">No bills yet. Invoices and receipts from the clinic will appear here.</p>
        )}
      </Card>
      <Card>
        <CardHeader eyebrow="Receipts" title="Payments made" />
        {(payments ?? []).length ? (
          <ul className="divide-y divide-border text-sm">
            {(payments ?? []).map((p) => (
              <li key={p.id} className="flex justify-between gap-3 px-5 py-3">
                <span>
                  {d(p.received_at)} <span className="font-mono text-xs text-text-muted">· {p.receipt_number}</span>
                </span>
                <span className={`tabular-nums ${p.status === "completed" ? "" : "text-text-muted line-through"}`}>{formatINR(p.amount_paise)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 pb-4 text-sm text-text-muted">No payments yet.</p>
        )}
      </Card>
      {(ledger ?? []).length > 0 && (
        <Card>
          <CardHeader eyebrow="Wallet" title="Wallet history" />
          <ul className="divide-y divide-border text-sm">
            {(ledger ?? []).map((t) => (
              <li key={t.id} className="flex justify-between gap-3 px-5 py-3">
                <span className="min-w-0">
                  {d(t.created_at)} <span className="text-xs text-text-muted">· {t.remarks ?? t.kind.replace(/_/g, " ")}</span>
                </span>
                <span className={`shrink-0 tabular-nums ${t.amount_paise < 0 ? "text-destructive" : "text-status-completed"}`}>
                  {t.amount_paise > 0 ? "+" : ""}
                  {formatINR(t.amount_paise)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
