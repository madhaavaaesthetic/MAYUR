import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { QUOTE_STATUSES, type QuoteItem } from "@/config/enquiries";
import { can, requireStaff } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatPhone } from "@/lib/utils";
import { PrintButton } from "../../../billing/invoice-actions";
import { quoteCatalog } from "../../data";
import { QuotationBuilder, QuoteStatusActions } from "../../widgets";
import { BackLink } from "@/components/ui/back-link";
import { DocumentFooter, MadhaavLetterhead } from "@/components/brand/madhaav";
import { Pencil } from "lucide-react";

export const metadata: Metadata = { title: "Quotation" };

/** Printable quotation with versions; converts to an invoice via /billing/new?quote=. */
export default async function QuotationPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff();
  if (!can(ctx, "enquiries", "view") && !can(ctx, "billing", "view")) notFound();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: q } = await supabase
    .from("quotations")
    .select(
      "id, number, version, title, items, gross_paise, discount_paise, total_paise, valid_till, notes, status, branch_id, enquiry_id, patient_id, converted_invoice_id, created_at, enquiries(name, phone), patients(full_name, code, phone), branches(name, address, phone, gstin), creator:staff_profiles!quotations_created_by_fkey(full_name), invoices(number)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!q) notFound();

  const [{ data: versions }, { data: biz }, catalog] = await Promise.all([
    supabase.from("quotations").select("id, version, status, total_paise").eq("number", q.number).order("version"),
    supabase.from("businesses").select("legal_name, name").maybeSingle(),
    can(ctx, "enquiries", "create") ? quoteCatalog(q.branch_id) : Promise.resolve([]),
  ]);
  const items = q.items as unknown as QuoteItem[];
  const enquiry = q.enquiries as { name: string; phone: string | null } | null;
  const patient = q.patients as { full_name: string; code: string; phone: string | null } | null;
  const branch = q.branches as { name: string; address: Record<string, string | undefined> | null; phone: string | null; gstin: string | null } | null;
  const addr = [branch?.address?.line1, branch?.address?.locality, branch?.address?.city, branch?.address?.state, branch?.address?.postal_code].filter(Boolean).join(", ");
  const st = QUOTE_STATUSES[q.status as keyof typeof QUOTE_STATUSES];
  const expired = q.valid_till < new Date().toISOString().slice(0, 10) && ["draft", "sent"].includes(q.status);
  const live = !["superseded", "converted"].includes(q.status);
  const canWork = can(ctx, "enquiries", "edit") || can(ctx, "billing", "create");

  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_360px] print:block">
      <Card className="theme-madhaav p-6 md:p-8 print:border-0 print:p-0 print:shadow-none">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <BackLink href={q.enquiry_id ? `/enquiries/${q.enquiry_id}` : "/enquiries"}>{q.enquiry_id ? "Enquiry" : "Enquiries"}</BackLink>
          <div className="flex items-center gap-2">
            {live && can(ctx, "enquiries", "create") && (
              <a href="#edit-quotation" className={buttonClass("secondary", "sm")}>
                <Pencil className="size-3.5" aria-hidden /> {q.status === "draft" ? "Edit" : "Revise"}
              </a>
            )}
            <PrintButton />
          </div>
        </div>
        <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-primary/70 pb-4">
          <MadhaavLetterhead
            legalName={biz?.legal_name || biz?.name || "Madhaav Aesthetic"}
            branchName={branch?.name}
            address={addr}
            contact={branch?.phone ? formatPhone(branch.phone) : null}
          />
          <div className="text-right text-sm">
            <p className="font-display text-2xl text-primary">Quotation</p>
            <p className="font-semibold">
              {q.number} · v{q.version}
            </p>
            <p className="text-text-muted">Date {formatDate(q.created_at)}</p>
            <p className={expired ? "font-semibold text-status-no-show" : "text-text-muted"}>Valid till {formatDate(q.valid_till)}</p>
          </div>
        </header>
        <div className="mt-4 text-sm">
          <p className="eyebrow">Prepared for</p>
          <p className="font-semibold">{patient ? `${patient.full_name} (${patient.code})` : enquiry?.name}</p>
          <p className="text-text-muted">{formatPhone(patient?.phone ?? enquiry?.phone ?? null)}</p>
        </div>
        <h1 className="mt-5 text-base font-semibold">{q.title}</h1>
        <table className="mt-3 w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-text-muted">
            <tr>
              <th className="py-2 pr-2">#</th>
              <th className="py-2 pr-2">Item</th>
              <th className="py-2 pr-2 text-right">Qty</th>
              <th className="py-2 pr-2 text-right">Rate</th>
              <th className="py-2 pr-2 text-right">Discount</th>
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.map((i, n) => {
              const g = Math.round(i.qty * i.rate_paise);
              const d = Math.round((g * (i.discount_pct ?? 0)) / 100);
              return (
                <tr key={n}>
                  <td className="py-2 pr-2 text-text-muted">{n + 1}</td>
                  <td className="py-2 pr-2">
                    {i.description}
                    {i.sessions ? <span className="text-text-muted"> · {i.sessions} sessions</span> : null}
                  </td>
                  <td className="py-2 pr-2 text-right tabular-nums">{i.qty}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{formatINR(i.rate_paise)}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">{i.discount_pct ? `${i.discount_pct}%` : "—"}</td>
                  <td className="py-2 text-right tabular-nums">{formatINR(g - d)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <dl className="ml-auto mt-4 grid w-64 grid-cols-2 gap-1 text-sm tabular-nums">
          <dt className="text-text-muted">Gross</dt>
          <dd className="text-right">{formatINR(q.gross_paise)}</dd>
          <dt className="text-text-muted">Discount</dt>
          <dd className="text-right">− {formatINR(q.discount_paise)}</dd>
          <dt className="border-t border-border pt-1 font-semibold">Quoted total</dt>
          <dd className="border-t border-border pt-1 text-right font-semibold">{formatINR(q.total_paise)}</dd>
        </dl>
        {q.notes && <p className="mt-5 whitespace-pre-wrap text-sm">{q.notes}</p>}
        <DocumentFooter
          note={
            <>
              Prices include GST where applicable; the final invoice shows the tax breakup. Treatment is subject to the doctor&apos;s assessment and informed consent. This quotation is
              valid until {formatDate(q.valid_till)}.{branch?.gstin ? ` GSTIN ${branch.gstin}.` : ""} EMI is available through our financing partner; ask the front desk.
              <br />
              Prepared by {(q.creator as { full_name: string } | null)?.full_name ?? "—"}
            </>
          }
        />
      </Card>

      <div className="flex flex-col gap-5 print:hidden">
        <Card>
          <CardHeader title="Status" actions={<Badge tone={expired ? "danger" : (st?.tone ?? "neutral")}>{expired ? "Expired" : (st?.label ?? q.status)}</Badge>} />
          <div className="flex flex-col gap-3 p-5 text-sm">
            {canWork && live && <QuoteStatusActions id={q.id} status={q.status} />}
            {q.status === "converted" && q.converted_invoice_id && (
              <Link href={`/billing/${q.converted_invoice_id}`} className={buttonClass("secondary", "sm", "self-start")}>
                Invoice {(q.invoices as { number: string } | null)?.number ?? ""}
              </Link>
            )}
            {live && can(ctx, "billing", "create") &&
              (q.patient_id ? (
                <Link href={`/billing/new?quote=${q.id}`} className={buttonClass("primary", "sm", "self-start")}>
                  Convert to invoice
                </Link>
              ) : (
                <p className="text-xs text-text-muted">
                  Register the person as a patient (from the enquiry) to convert this quotation to an invoice.
                </p>
              ))}
          </div>
        </Card>
        {(versions?.length ?? 0) > 1 && (
          <Card>
            <CardHeader title="Versions" />
            <ul className="divide-y divide-border text-sm">
              {(versions ?? []).map((v) => (
                <li key={v.id}>
                  <Link href={`/enquiries/quotations/${v.id}`} className={`flex items-center justify-between px-5 py-2 hover:bg-surface-sunken ${v.id === q.id ? "font-semibold" : ""}`}>
                    <span>v{v.version}</span>
                    <span className="tabular-nums">{formatINR(v.total_paise)}</span>
                    <span className="text-xs text-text-muted">{QUOTE_STATUSES[v.status as keyof typeof QUOTE_STATUSES]?.label ?? v.status}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {live && can(ctx, "enquiries", "create") && (
          <Card id="edit-quotation" className="scroll-mt-24">
            <CardHeader title={q.status === "draft" ? "Edit draft" : "Revise (new version)"} eyebrow={q.status === "draft" ? "Changes save to this quotation" : "Sent quotations stay as they were; saving makes the next version"} />
            <div className="p-5">
              <QuotationBuilder
                branchId={q.branch_id}
                enquiryId={q.enquiry_id}
                patientId={q.patient_id}
                catalog={catalog}
                quotationId={q.id}
                editable={q.status === "draft"}
                initial={{ title: q.title, validTill: q.valid_till, notes: q.notes ?? "", items }}
              />
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
