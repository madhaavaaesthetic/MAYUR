import { DocumentFooter, MadhaavLetterhead } from "@/components/brand/madhaav";
import { EMI_INSTALMENT_STATUS, EMI_TERMS, PAYMENT_METHODS, type EmiInstalmentStatus, type PaymentMethod } from "@/config/billing";
import { amountInWords } from "@/lib/invoice";
import type { InvoiceDoc } from "@/lib/invoice-doc";
import { formatINR } from "@/lib/money";
import { cn, formatDate, formatDateTime, formatPhone } from "@/lib/utils";

/**
 * The printable tax invoice, in Madhaav Aesthetic's letterhead and colours. Shows the lines, GST, totals,
 * how it was paid (cash / card / UPI / EMI with references), any EMI plan with its schedule and terms,
 * and credit notes. Used by the staff invoice page and the patient's "My bills" view.
 */
export function InvoiceDocument({ doc, patientName }: { doc: InvoiceDoc; patientName?: React.ReactNode }) {
  const { inv, branch, address, patient, items, payments, business, credits, plans } = doc;
  const byRate = new Map<number, { taxable: number; cgst: number; sgst: number; igst: number }>();
  for (const it of items) {
    const r = byRate.get(Number(it.gst_pct)) ?? { taxable: 0, cgst: 0, sgst: 0, igst: 0 };
    r.taxable += it.taxable_paise;
    r.cgst += it.cgst_paise;
    r.sgst += it.sgst_paise;
    r.igst += it.igst_paise;
    byRate.set(Number(it.gst_pct), r);
  }
  const live = payments.filter((p) => p.status !== "reversed");
  const activePlans = plans.filter((p) => p.status !== "cancelled");

  return (
    <article className="theme-madhaav rounded-[var(--radius-card)] bg-surface text-text print:rounded-none">
      {inv.status === "void" && (
        <p className="mb-5 rounded-[var(--radius-control)] bg-status-cancelled-tint px-4 py-2.5 text-sm text-status-cancelled">
          Void: {inv.void_reason}
        </p>
      )}

      <header className="flex flex-wrap items-start justify-between gap-6 border-b-2 border-primary/70 pb-5">
        <MadhaavLetterhead
          legalName={business.legal_name || business.name}
          branchName={branch.name}
          address={address}
          contact={[branch.phone ? formatPhone(branch.phone) : null, branch.email].filter(Boolean).join(" · ")}
          gstin={branch.gstin}
        />
        <div className="text-right">
          <p className="font-display text-2xl text-primary">Tax Invoice</p>
          <p className="mt-1 font-mono text-sm font-semibold">{inv.number}</p>
          <p className="text-sm text-text-muted">{formatDate(inv.invoice_date)}</p>
          {inv.appointments && <p className="mt-1 font-mono text-xs text-text-muted">Visit {(inv.appointments as { ref: string }).ref}</p>}
        </div>
      </header>

      <section className="grid gap-4 border-b border-border py-5 text-sm sm:grid-cols-2">
        <div>
          <p className="eyebrow">Billed to</p>
          <p className="mt-1 font-semibold">{patientName ?? patient.full_name}</p>
          <p className="font-mono text-xs text-text-muted">Patient no. {patient.code}</p>
          {patient.phone && <p className="text-text-muted">{formatPhone(patient.phone)}</p>}
        </div>
        <div className="sm:text-right">
          <p className="eyebrow">Details</p>
          <p className="mt-1 text-text-muted">Place of supply: {branch.address?.state || "Branch state"}</p>
          {inv.salesperson && <p className="text-text-muted">Attended by: {(inv.salesperson as { full_name: string }).full_name}</p>}
        </div>
      </section>

      <div className="overflow-x-auto">
        <table className="w-full text-[12px] sm:min-w-[620px] sm:text-[13px]">
          <thead>
            <tr className="border-b border-border bg-surface-sunken text-left text-xs text-text-muted print:bg-transparent">
              <th className="px-2 py-2">#</th>
              <th className="py-2 pr-2">Item</th>
              <th className="py-2 pr-2 text-right">Qty</th>
              <th className="py-2 pr-2 text-right">Rate</th>
              <th className="hidden sm:table-cell print:table-cell py-2 pr-2 text-right">Disc.</th>
              <th className="hidden sm:table-cell print:table-cell py-2 pr-2 text-right">Taxable</th>
              <th className="hidden sm:table-cell print:table-cell py-2 pr-2 text-right">GST</th>
              <th className="py-2 pr-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.map((it) => (
              <tr key={it.id}>
                <td className="px-2 py-2 text-text-muted">{it.sort}</td>
                <td className="py-2 pr-2">
                  {it.description}
                  {it.sac_code && <span className="block text-[11px] text-text-muted">SAC {it.sac_code}</span>}
                  {it.discount_paise > 0 && <span className="block text-[11px] text-text-muted sm:hidden print:hidden">Discount {formatINR(it.discount_paise)} · GST {Number(it.gst_pct) ? `${Number(it.gst_pct)}%` : "nil"}</span>}
                </td>
                <td className="py-2 pr-2 text-right">{Number(it.qty)}</td>
                <td className="py-2 pr-2 text-right">{formatINR(it.rate_paise)}</td>
                <td className="hidden sm:table-cell print:table-cell py-2 pr-2 text-right">{it.discount_paise ? `${formatINR(it.discount_paise)}${it.discount_label?.endsWith("%") ? ` (${it.discount_label})` : ""}` : "—"}</td>
                <td className="hidden sm:table-cell print:table-cell py-2 pr-2 text-right">{formatINR(it.taxable_paise)}</td>
                <td className="hidden sm:table-cell print:table-cell py-2 pr-2 text-right">{Number(it.gst_pct) ? `${Number(it.gst_pct)}%` : "Nil"}</td>
                <td className="py-2 pr-2 text-right font-semibold">{formatINR(it.total_paise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-5 grid gap-6 border-t border-border pt-5 sm:grid-cols-2">
        <div className="text-xs">
          <p className="eyebrow mb-2">GST summary</p>
          <table className="w-full">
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
          {inv.inter_state ? (
            <Row label="IGST" v={inv.igst_paise} />
          ) : (
            <>
              <Row label="CGST" v={inv.cgst_paise} />
              <Row label="SGST" v={inv.sgst_paise} />
            </>
          )}
          {inv.round_off_paise !== 0 && <Row label="Round off" v={inv.round_off_paise} />}
          <div className="mt-1 flex justify-between border-t border-border pt-2 text-base font-semibold">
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

      {live.length > 0 && (
        <section className="mt-6">
          <p className="eyebrow mb-2">Payment received</p>
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-xs text-text-muted">
                <th className="py-1.5 pr-2 font-normal">Date</th>
                <th className="py-1.5 pr-2 font-normal">Receipt</th>
                <th className="py-1.5 pr-2 font-normal">Paid by</th>
                <th className="py-1.5 text-right font-normal">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {live.flatMap((p) =>
                p.payment_splits.map((s, i) => (
                  <tr key={`${p.id}-${i}`}>
                    <td className="py-1.5 pr-2">{formatDate(p.received_at)}</td>
                    <td className="py-1.5 pr-2 font-mono text-xs">{p.receipt_number}</td>
                    <td className="py-1.5 pr-2">
                      {PAYMENT_METHODS[s.method as PaymentMethod] ?? s.method}
                      {s.method === "emi" ? ` · ${activePlans.find((pl) => pl.reference_no === s.txn_ref)?.provider ?? "EMI provider"}` : ""}
                      {s.txn_ref && <span className="text-text-muted"> · ref {s.txn_ref}</span>}
                    </td>
                    <td className="py-1.5 text-right">{formatINR(s.amount_paise)}</td>
                  </tr>
                )),
              )}
            </tbody>
          </table>
        </section>
      )}

      {activePlans.map((pl) => (
        <section key={pl.id} className="mt-6 rounded-[var(--radius-control)] border border-primary/40 bg-primary-tint/40 p-4 print:bg-transparent">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-semibold text-primary">EMI with {pl.provider}</p>
            <p className="font-mono text-xs">Loan / application no. {pl.reference_no}</p>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-[13px] sm:grid-cols-3">
            <Pair k="Financed" v={formatINR(pl.financed_paise)} />
            <Pair k="Down payment" v={formatINR(pl.down_payment_paise)} />
            <Pair k="Tenure" v={`${pl.tenure_months} months`} />
            <Pair k="Monthly EMI" v={formatINR(pl.emi_paise)} />
            <Pair k="Interest" v={Number(pl.interest_pct) ? `${Number(pl.interest_pct)}% a year` : "No-cost EMI (0%)"} />
            {pl.processing_fee_paise > 0 && <Pair k="Processing fee" v={formatINR(pl.processing_fee_paise)} />}
            <Pair k="First instalment" v={formatDate(pl.first_due_date)} />
            <Pair k="Total of instalments" v={formatINR(pl.emi_paise * pl.tenure_months)} />
            {pl.status !== "active" && <Pair k="Status" v={`${pl.status} · ${pl.closed_reason ?? ""}`} />}
          </dl>
          {pl.notes && <p className="mt-2 text-xs text-text-muted">Note: {pl.notes}</p>}
          <table className="mt-3 w-full text-xs">
            <thead>
              <tr className="border-b border-border text-left text-text-muted">
                <th className="py-1 pr-2 font-normal">#</th>
                <th className="py-1 pr-2 font-normal">Due on</th>
                <th className="py-1 pr-2 text-right font-normal">Amount</th>
                <th className="py-1 text-right font-normal">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {pl.emi_installments.map((i) => (
                <tr key={i.id}>
                  <td className="py-1 pr-2">{i.seq}</td>
                  <td className="py-1 pr-2">{formatDate(i.due_date)}</td>
                  <td className="py-1 pr-2 text-right">{formatINR(i.amount_paise)}</td>
                  <td className="py-1 text-right">{EMI_INSTALMENT_STATUS[i.status as EmiInstalmentStatus]?.label ?? i.status}{i.paid_on ? ` · ${formatDate(i.paid_on)}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 rounded-[var(--radius-control)] bg-surface px-3 py-2 text-xs font-semibold leading-relaxed text-text print:border print:border-border">{EMI_TERMS}</p>
        </section>
      ))}

      {credits.length > 0 && (
        <section className="mt-6 text-[13px]">
          <p className="eyebrow mb-2">Credit notes</p>
          {credits.map((c) => (
            <p key={c.id} className="flex justify-between gap-3">
              <span>
                <span className="font-mono text-xs">{c.number}</span> · {formatDate(c.note_date)} · {c.reason}
              </span>
              <span className="tabular-nums">−{formatINR(c.amount_paise)}</span>
            </p>
          ))}
        </section>
      )}

      {inv.notes && <p className="mt-4 whitespace-pre-line text-sm">{inv.notes}</p>}

      <DocumentFooter
        note={
          <>
            Computer-generated invoice · created {formatDateTime(inv.created_at)}
            {inv.creator ? ` by ${(inv.creator as { full_name: string }).full_name}` : ""}. Prices include GST as shown. Please keep this invoice for your records.
          </>
        }
      />
    </article>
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

function Pair({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="text-[11px] text-text-muted">{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}
