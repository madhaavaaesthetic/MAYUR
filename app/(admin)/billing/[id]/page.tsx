import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { INVOICE_STATUSES, PAYMENT_METHODS, type InvoiceStatus, type PaymentMethod } from "@/config/billing";
import { can, requirePermission } from "@/lib/auth/staff";
import { amountInWords } from "@/lib/invoice";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDate, formatDateTime, formatPhone } from "@/lib/utils";
import { PrintButton, ReversePaymentButton, StartPackagesButton, VoidInvoiceButton } from "../invoice-actions";
import { razorpayConfigured } from "@/lib/integrations/razorpay";
import { CreditNoteForm } from "../credit-note-form";
import { PaymentLinkButton } from "../payment-link";
import { PaymentPanel } from "../payment-panel";

export const metadata: Metadata = { title: "Invoice" };

type Address = { line1?: string | null; locality?: string | null; city?: string | null; state?: string | null; postal_code?: string | null };

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pay?: string }> }) {
  const ctx = await requirePermission("billing", "view");
  const { id } = await params;
  const { pay } = await searchParams;
  const supabase = await createClient();

  const { data: inv } = await supabase
    .from("invoices")
    .select(
      "*, branches(name, code, gstin, address, phone, email), patients(id, code, full_name, phone, email, address), salesperson:staff_profiles!invoices_salesperson_id_fkey(full_name), creator:staff_profiles!invoices_created_by_fkey(full_name), invoice_items(*), appointments(ref)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!inv) notFound();

  const packageLineIds = ((inv.invoice_items ?? []) as { id: string; kind: string }[]).filter((i) => i.kind === "package").map((i) => i.id);
  const { data: startedPackages } = packageLineIds.length
    ? await supabase.from("package_instances").select("id, invoice_item_id, name, status, total_sessions").in("invoice_item_id", packageLineIds)
    : { data: [] as { id: string; invoice_item_id: string | null; name: string; status: string; total_sessions: number }[] };
  const unstarted = packageLineIds.filter((lid) => !(startedPackages ?? []).some((p) => p.invoice_item_id === lid));

  const [{ data: payments }, { data: wallet }, { data: business }, { data: credits }] = await Promise.all([
    supabase
      .from("payments")
      .select("id, receipt_number, amount_paise, received_at, status, notes, reversal_reason, payment_splits(method, amount_paise, txn_ref), receiver:staff_profiles!payments_received_by_fkey(full_name)")
      .eq("invoice_id", inv.id)
      .order("received_at"),
    supabase.from("wallets").select("balance_paise").eq("patient_id", inv.patient_id).maybeSingle(),
    supabase.from("businesses").select("name, legal_name").eq("id", inv.business_id).single(),
    supabase.from("credit_notes").select("id, number, note_date, amount_paise, to_wallet_paise, reason").eq("invoice_id", inv.id).order("number"),
  ]);

  const branch = inv.branches as { name: string; code: string; gstin: string | null; address: Address; phone: string | null; email: string | null };
  const patient = inv.patients as { id: string; code: string; full_name: string; phone: string | null; email: string | null };
  const items = [...((inv.invoice_items ?? []) as { id: string; sort: number; description: string; sac_code: string | null; qty: number; rate_paise: number; discount_label: string | null; discount_paise: number; gst_pct: number; taxable_paise: number; cgst_paise: number; sgst_paise: number; igst_paise: number; total_paise: number }[])].sort((a, b) => a.sort - b.sort);
  const fullyCredited = inv.credited_paise > 0 && inv.credited_paise >= inv.total_paise;
  const status = fullyCredited ? { label: "Credited", tone: "neutral" as const } : INVOICE_STATUSES[inv.status as InvoiceStatus];
  const addr = [branch.address?.line1, branch.address?.locality, branch.address?.city, branch.address?.state, branch.address?.postal_code].filter(Boolean).join(", ");

  const byRate = new Map<number, { taxable: number; cgst: number; sgst: number; igst: number }>();
  for (const it of items) {
    const r = byRate.get(Number(it.gst_pct)) ?? { taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    r.taxable += it.taxable_paise;
    r.cgst += it.cgst_paise;
    r.sgst += it.sgst_paise;
    r.igst += it.igst_paise;
    byRate.set(Number(it.gst_pct), r);
  }
  const canPay = can(ctx, "billing", "create") && inv.status !== "void" && inv.balance_paise > 0;
  const canApprove = can(ctx, "billing", "approve");

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_380px] print:block">
      {/* ───── Printable invoice ───── */}
      <Card className="p-6 md:p-8 print:border-0 print:p-0 print:shadow-none">
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4 print:hidden">
          <div className="flex items-center gap-2">
            <Badge tone={status.tone}>{status.label}</Badge>
            {inv.appointments && <span className="font-mono text-xs text-text-muted">Visit {(inv.appointments as { ref: string }).ref}</span>}
          </div>
          <div className="flex gap-2">
            <PrintButton />
            {canApprove && inv.status !== "void" && inv.amount_paid_paise === 0 && inv.credited_paise === 0 && <VoidInvoiceButton invoiceId={inv.id} />}
          </div>
        </div>

        {inv.status === "void" && (
          <p className="mb-5 rounded-[var(--radius-control)] bg-status-cancelled-tint px-4 py-2.5 text-sm text-status-cancelled">
            Void: {inv.void_reason}
          </p>
        )}

        <header className="flex flex-wrap items-start justify-between gap-6 border-b border-border pb-5">
          <div>
            <Image src="/logo.png" alt="Madhaav Aesthetic" width={1812} height={868} className="mb-2 h-auto w-36" />
            <p className="font-semibold text-text">{business?.legal_name || business?.name}</p>
            <p className="text-sm text-text-muted">{branch.name}</p>
            {addr && <p className="max-w-sm text-xs text-text-muted">{addr}</p>}
            <p className="text-xs text-text-muted">{[branch.phone ? formatPhone(branch.phone) : null, branch.email].filter(Boolean).join(" · ")}</p>
            {branch.gstin && <p className="mt-1 font-mono text-xs text-text">GSTIN {branch.gstin}</p>}
          </div>
          <div className="text-right">
            <p className="font-display text-2xl text-text">Tax Invoice</p>
            <p className="mt-1 font-mono text-sm font-semibold text-text">{inv.number}</p>
            <p className="text-sm text-text-muted">{formatDate(inv.invoice_date)}</p>
          </div>
        </header>

        <section className="grid gap-4 border-b border-border py-5 text-sm sm:grid-cols-2">
          <div>
            <p className="eyebrow">Billed to</p>
            <p className="mt-1 font-semibold text-text">
              <Link href={`/patients/${patient.id}?tab=billing`} className="hover:underline print:no-underline">
                {patient.full_name}
              </Link>
            </p>
            <p className="font-mono text-xs text-text-muted">{patient.code}</p>
            {patient.phone && <p className="text-text-muted">{formatPhone(patient.phone)}</p>}
          </div>
          <div className="sm:text-right">
            <p className="eyebrow">Details</p>
            <p className="mt-1 text-text-muted">Place of supply: {branch.address?.state || "Branch state"}</p>
            <p className="text-text-muted">Source: {inv.revenue_source}</p>
            {inv.salesperson && <p className="text-text-muted">Salesperson: {(inv.salesperson as { full_name: string }).full_name}</p>}
          </div>
        </section>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-xs text-text-muted">
                <th className="py-2 pr-2">#</th>
                <th className="py-2 pr-2">Item</th>
                <th className="py-2 pr-2 text-right">Qty</th>
                <th className="py-2 pr-2 text-right">Rate</th>
                <th className="py-2 pr-2 text-right">Disc.</th>
                <th className="py-2 pr-2 text-right">Taxable</th>
                <th className="py-2 pr-2 text-right">GST</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((it) => (
                <tr key={it.id}>
                  <td className="py-2 pr-2 text-text-muted">{it.sort}</td>
                  <td className="py-2 pr-2">
                    <span className="text-text">{it.description}</span>
                    {it.sac_code && <span className="block text-[11px] text-text-muted">SAC {it.sac_code}</span>}
                  </td>
                  <td className="py-2 pr-2 text-right tabular-nums">{Number(it.qty)}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{formatINR(it.rate_paise)}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{it.discount_paise ? `${formatINR(it.discount_paise)}${it.discount_label?.endsWith("%") ? ` (${it.discount_label})` : ""}` : "—"}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{formatINR(it.taxable_paise)}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{Number(it.gst_pct) ? `${Number(it.gst_pct)}%` : "Nil"}</td>
                  <td className="py-2 text-right font-semibold tabular-nums">{formatINR(it.total_paise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-5 grid gap-6 border-t border-border pt-5 sm:grid-cols-2">
          <div className="text-xs">
            <p className="eyebrow mb-2">GST summary</p>
            <table className="w-full tabular-nums">
              <thead className="text-text-muted">
                <tr>
                  <th className="text-left font-normal">Rate</th>
                  <th className="text-right font-normal">Taxable</th>
                  <th className="text-right font-normal">{inv.inter_state ? "IGST" : "CGST"}</th>
                  {!inv.inter_state && <th className="text-right font-normal">SGST</th>}
                </tr>
              </thead>
              <tbody>
                {[...byRate.entries()].sort(([a], [b]) => a - b).map(([rate, r]) => (
                  <tr key={rate}>
                    <td>{rate ? `${rate}%` : "Nil / exempt"}</td>
                    <td className="text-right">{formatINR(r.taxable)}</td>
                    <td className="text-right">{formatINR(inv.inter_state ? r.igst : r.cgst)}</td>
                    {!inv.inter_state && <td className="text-right">{formatINR(r.sgst)}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className="flex flex-col gap-1.5 text-sm">
            <Row label="Items total" v={inv.gross_paise} />
            {inv.discount_paise > 0 && <Row label="Discount" v={-inv.discount_paise} />}
            <Row label="Taxable value" v={inv.taxable_paise} />
            {inv.inter_state ? <Row label="IGST" v={inv.igst_paise} /> : (
              <>
                <Row label="CGST" v={inv.cgst_paise} />
                <Row label="SGST" v={inv.sgst_paise} />
              </>
            )}
            {inv.round_off_paise !== 0 && <Row label="Round off" v={inv.round_off_paise} />}
            <div className="mt-1 flex justify-between border-t border-border pt-2 text-base font-semibold text-text">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatINR(inv.total_paise)}</dd>
            </div>
            {inv.credited_paise > 0 && <Row label="Credit notes" v={-inv.credited_paise} />}
            <Row label="Paid" v={inv.amount_paid_paise} />
            <div className={cn("flex justify-between font-semibold", inv.balance_paise > 0 && inv.status !== "void" ? "text-destructive" : "text-status-completed")}>
              <dt>Balance due</dt>
              <dd className="tabular-nums">{formatINR(inv.status === "void" ? 0 : inv.balance_paise)}</dd>
            </div>
          </dl>
        </div>
        <p className="mt-4 text-xs text-text-muted">{amountInWords(inv.total_paise)}</p>
        {inv.notes && <p className="mt-3 whitespace-pre-line text-sm text-text">{inv.notes}</p>}
        <p className="mt-6 text-[11px] text-text-faint">
          Created {formatDateTime(inv.created_at)}
          {inv.creator ? ` by ${(inv.creator as { full_name: string }).full_name}` : ""}. Computer-generated invoice.
        </p>
      </Card>

      {/* ───── Payments ───── */}
      <div className="flex flex-col gap-5 print:hidden">
        {packageLineIds.length > 0 && (
          <Card>
            <CardHeader title="Packages" />
            <div className="flex flex-col gap-2 p-5 text-sm">
              {(startedPackages ?? []).map((p) => (
                <Link key={p.id} href={`/patients/${patient.id}?tab=packages`} className="flex items-center justify-between hover:underline">
                  <span className="font-semibold text-text">{p.name}</span>
                  <span className="text-text-muted">
                    {p.total_sessions} sessions · {p.status}
                  </span>
                </Link>
              ))}
              {unstarted.length > 0 && inv.status !== "void" && (
                <>
                  <p className="text-text-muted">
                    {unstarted.length} package{unstarted.length > 1 ? "s" : ""} on this invoice {unstarted.length > 1 ? "haven't" : "hasn't"} been started.
                  </p>
                  {can(ctx, "billing", "create") && <StartPackagesButton invoiceId={inv.id} />}
                </>
              )}
            </div>
          </Card>
        )}
        {canPay && (
          <Card>
            <CardHeader eyebrow={`Balance ${formatINR(inv.balance_paise)}`} title="Take payment" />
            <div className="p-5">
              <PaymentPanel branchId={inv.branch_id} patientId={inv.patient_id} invoiceId={inv.id} balancePaise={inv.balance_paise} walletPaise={wallet?.balance_paise ?? 0} autoFocus={pay === "1"} />
            </div>
            <div className="border-t border-border px-5 py-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Or collect online</p>
              <PaymentLinkButton
                branchId={inv.branch_id}
                patientId={inv.patient_id}
                invoiceId={inv.id}
                amountPaise={inv.balance_paise}
                connected={razorpayConfigured()}
              />
            </div>
          </Card>
        )}
        <Card>
          <CardHeader title="Payments" eyebrow={wallet ? `Wallet ${formatINR(wallet.balance_paise)}` : undefined} />
          {payments && payments.length > 0 ? (
            <ul className="divide-y divide-border">
              {payments.map((p) => (
                <li key={p.id} className={cn("px-5 py-3 text-sm", p.status === "reversed" && "bg-surface-sunken/60")}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-xs text-text-muted">{p.receipt_number}</span>
                    <span className={cn("font-semibold tabular-nums", p.status === "reversed" && "text-text-muted line-through decoration-1")}>{formatINR(p.amount_paise)}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-text-muted">
                    {formatDateTime(p.received_at)}
                    {p.receiver ? ` · ${(p.receiver as { full_name: string }).full_name}` : ""}
                  </p>
                  <p className="mt-1 text-xs text-text">
                    {(p.payment_splits as { method: PaymentMethod; amount_paise: number; txn_ref: string | null }[])
                      .map((s) => `${PAYMENT_METHODS[s.method]} ${formatINR(s.amount_paise)}${s.txn_ref ? ` (${s.txn_ref})` : ""}`)
                      .join(" + ")}
                  </p>
                  {p.status === "reversed" ? (
                    <p className="mt-1 text-xs text-destructive">Reversed: {p.reversal_reason}</p>
                  ) : (
                    canApprove && (
                      <div className="mt-1 text-right">
                        <ReversePaymentButton paymentId={p.id} />
                      </div>
                    )
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-6 text-sm text-text-muted">No payments yet.</p>
          )}
        </Card>
        {(credits?.length || (can(ctx, "billing", "refund") && inv.status !== "void" && inv.total_paise > inv.credited_paise)) && (
          <Card>
            <CardHeader title="Credit notes" />
            {credits && credits.length > 0 && (
              <ul className="divide-y divide-border border-b border-border">
                {credits.map((c) => (
                  <li key={c.id} className="px-5 py-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <Link href={`/billing/credit-notes/${c.id}`} className="font-mono text-xs font-semibold text-peacock-deep hover:underline">
                        {c.number}
                      </Link>
                      <span className="font-semibold tabular-nums">−{formatINR(c.amount_paise)}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-text-muted">
                      {formatDate(c.note_date)} · {c.reason}
                      {c.to_wallet_paise > 0 ? ` · ${formatINR(c.to_wallet_paise)} to wallet` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            {can(ctx, "billing", "refund") && inv.status !== "void" && inv.total_paise > inv.credited_paise && (
              <div className="p-5">
                <CreditNoteForm invoiceId={inv.id} creditablePaise={inv.total_paise - inv.credited_paise} balancePaise={inv.balance_paise} />
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}

function Row({ label, v }: { label: string; v: number }) {
  return (
    <div className="flex justify-between text-text-muted">
      <dt>{label}</dt>
      <dd className="tabular-nums">{v < 0 ? `−${formatINR(-v)}` : formatINR(v)}</dd>
    </div>
  );
}
