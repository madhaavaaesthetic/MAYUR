import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { INVOICE_STATUSES, PAYMENT_METHODS, type InvoiceStatus, type PaymentMethod } from "@/config/billing";
import { InvoiceDocument } from "@/components/billing/invoice-document";
import { loadInvoiceDoc } from "@/lib/invoice-doc";
import { EmiPanel } from "../emi-panel";
import { can, requirePermission } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDate, formatDateTime, formatPhone } from "@/lib/utils";
import { Pencil } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { invoiceEditBlock } from "./edit-rules";
import { PrintButton, ReversePaymentButton, StartPackagesButton, VoidInvoiceButton } from "../invoice-actions";
import { razorpayConfigured } from "@/lib/integrations/razorpay";
import { CreditNoteForm } from "../credit-note-form";
import { PaymentLinkButton } from "../payment-link";
import { PaymentPanel } from "../payment-panel";

export const metadata: Metadata = { title: "Invoice" };


export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ pay?: string; edited?: string; dup?: string }> }) {
  const ctx = await requirePermission("billing", "view");
  const { id } = await params;
  const { pay, edited, dup } = await searchParams;
  const supabase = await createClient();

  const doc = await loadInvoiceDoc(supabase, id);
  if (!doc) notFound();
  const { inv, patient, payments, credits, plans } = doc;

  const packageLineIds = doc.items.filter((i) => (i as { kind?: string }).kind === "package").map((i) => i.id);
  const { data: startedPackages } = packageLineIds.length
    ? await supabase.from("package_instances").select("id, invoice_item_id, name, status, total_sessions").in("invoice_item_id", packageLineIds)
    : { data: [] as { id: string; invoice_item_id: string | null; name: string; status: string; total_sessions: number }[] };
  const unstarted = packageLineIds.filter((lid) => !(startedPackages ?? []).some((p) => p.invoice_item_id === lid));
  const { data: wallet } = await supabase.from("wallets").select("balance_paise").eq("patient_id", inv.patient_id).maybeSingle();

  const fullyCredited = inv.credited_paise > 0 && inv.credited_paise >= inv.total_paise;
  const status = fullyCredited ? { label: "Credited", tone: "neutral" as const } : INVOICE_STATUSES[inv.status as InvoiceStatus];
  const canPay = can(ctx, "billing", "create") && inv.status !== "void" && inv.balance_paise > 0;
  const canApprove = can(ctx, "billing", "approve");
  const editBlock = can(ctx, "billing", "edit") ? await invoiceEditBlock(supabase, inv) : "no permission";
  const { data: revisions } = await supabase
    .from("invoice_revisions")
    .select("id, revision, reason, edited_at, previous, editor:staff_profiles!invoice_revisions_edited_by_fkey(full_name)")
    .eq("invoice_id", inv.id)
    .order("revision", { ascending: false });

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_400px] print:block">
      {/* ───── Printable invoice (Madhaav Aesthetic letterhead) ───── */}
      <Card className="p-6 md:p-8 print:border-0 print:p-0 print:shadow-none">
        {edited === "1" && (
          <p role="status" className="mb-4 rounded-[var(--radius-control)] bg-status-completed-tint px-4 py-2.5 text-sm text-status-completed print:hidden">
            Changes saved. The previous version is kept in the edit history.
          </p>
        )}
        {dup === "1" && (
          <p role="status" className="mb-4 rounded-[var(--radius-control)] bg-primary-tint px-4 py-2.5 text-sm text-text print:hidden">
            This bill had already been saved, so it wasn&apos;t saved again. This is the one on record.
          </p>
        )}
        <div className="mb-6 flex flex-wrap items-start justify-between gap-4 print:hidden">
          <Badge tone={status.tone}>{status.label}</Badge>
          <div className="flex gap-2">
            {!editBlock && (
              <Link href={`/billing/${inv.id}/edit`} className={buttonClass("secondary", "sm")}>
                <Pencil className="size-3.5" aria-hidden /> Edit
              </Link>
            )}
            <PrintButton />
            {canApprove && inv.status !== "void" && inv.amount_paid_paise === 0 && inv.credited_paise === 0 && <VoidInvoiceButton invoiceId={inv.id} />}
          </div>
        </div>
        <InvoiceDocument
          doc={doc}
          patientName={
            <Link href={`/patients/${patient.id}?tab=billing`} className="hover:underline print:no-underline">
              {patient.full_name}
            </Link>
          }
        />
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
              <PaymentPanel branchId={inv.branch_id} patientId={inv.patient_id} invoiceId={inv.id} balancePaise={inv.balance_paise} walletPaise={wallet?.balance_paise ?? 0} autoFocus={pay === "1"} canEmi={can(ctx, "billing", "edit")} />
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
        {(revisions ?? []).length > 0 && (
          <Card>
            <CardHeader title="Edit history" eyebrow={`Edited ${revisions!.length} time${revisions!.length === 1 ? "" : "s"}`} />
            <ul className="divide-y divide-border text-sm">
              {revisions!.map((r) => {
                const before = (r.previous as { header?: { total_paise?: number } } | null)?.header?.total_paise;
                return (
                  <li key={r.id} className="px-5 py-3">
                    <p className="font-semibold text-text">{r.reason}</p>
                    <p className="text-xs text-text-muted">
                      {formatDateTime(r.edited_at)} · {(r.editor as { full_name: string } | null)?.full_name ?? "staff"}
                      {before != null ? ` · total before ${formatINR(before)}` : ""}
                    </p>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
        {plans.length > 0 && (
          <Card>
            <CardHeader title="EMI" eyebrow="Mark instalments as the provider confirms them" />
            <EmiPanel plans={plans} canEdit={can(ctx, "billing", "edit")} canApprove={canApprove} />
          </Card>
        )}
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

