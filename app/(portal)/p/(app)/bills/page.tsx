import type { Metadata } from "next";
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
  const [{ data }, { data: payments }, { data: ledger }] = await Promise.all([
    me.supabase.rpc("portal_my_record"),
    me.supabase.from("payments").select("id, receipt_number, amount_paise, received_at, status").eq("patient_id", me.patientId).order("received_at", { ascending: false }).limit(50),
    // The wallet ledger isn't exposed to patients through RLS; read it for this patient only.
    createAdminClient().from("wallet_transactions").select("id, kind, amount_paise, remarks, created_at").eq("patient_id", me.patientId).order("created_at", { ascending: false }).limit(50),
  ]);
  const record = data as MyRecord | null;
  const invoices = record?.invoices ?? [];
  const due = invoices.reduce((s, i) => s + Math.max(0, i.balance_paise), 0);
  const online = razorpayConfigured();
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <Card className="p-4">
          <p className="text-xs text-text-muted">Outstanding</p>
          <p className={`mt-1 font-display text-2xl tabular-nums ${due > 0 ? "text-destructive" : ""}`}>{formatINR(due)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-text-muted">Wallet / advance</p>
          <p className="mt-1 font-display text-2xl tabular-nums">{formatINR(record?.wallet_paise ?? 0)}</p>
        </Card>
      </div>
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
                    <p className="font-semibold">
                      {formatINR(b.total_paise)} <span className="font-normal text-text-muted">· {d(b.date)}</span>
                    </p>
                    <p className="mt-0.5 truncate text-sm">{b.items.join(", ")}</p>
                    <p className="mt-0.5 text-xs text-text-muted">
                      {b.branch} · <span className="font-mono">{b.number}</span>
                      {b.balance_paise > 0 && <span className="font-semibold text-destructive"> · {formatINR(b.balance_paise)} due</span>}
                    </p>
                    {b.balance_paise >= 100 && <PayBillButton invoiceId={b.id} amountPaise={b.balance_paise} enabled={online} />}
                  </div>
                  <Badge tone={st.tone} className="shrink-0">
                    {st.label}
                  </Badge>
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
