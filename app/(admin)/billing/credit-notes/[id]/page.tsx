import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth/staff";
import { amountInWords } from "@/lib/invoice";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime, formatPhone } from "@/lib/utils";
import { PrintButton } from "../../invoice-actions";

export const metadata: Metadata = { title: "Credit note" };

type Address = { line1?: string | null; locality?: string | null; city?: string | null; state?: string | null; postal_code?: string | null };

export default async function CreditNotePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("billing", "view");
  const { id } = await params;
  const supabase = await createClient();
  const { data: cn } = await supabase
    .from("credit_notes")
    .select(
      "*, invoices(id, number, invoice_date, inter_state), branches(name, gstin, address, phone, email), patients(code, full_name, phone), businesses(name, legal_name), creator:staff_profiles!credit_notes_created_by_fkey(full_name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!cn) notFound();

  const inv = cn.invoices as { id: string; number: string; invoice_date: string; inter_state: boolean };
  const branch = cn.branches as { name: string; gstin: string | null; address: Address; phone: string | null; email: string | null };
  const patient = cn.patients as { code: string; full_name: string; phone: string | null };
  const business = cn.businesses as { name: string; legal_name: string | null };
  const addr = [branch.address?.line1, branch.address?.locality, branch.address?.city, branch.address?.state, branch.address?.postal_code].filter(Boolean).join(", ");

  return (
    <Card className="mx-auto max-w-3xl p-6 md:p-8 print:border-0 print:p-0 print:shadow-none">
      <div className="mb-6 flex justify-between gap-3 print:hidden">
        <Link href={`/billing/${inv.id}`} className="text-sm font-semibold text-peacock hover:underline">
          ← Invoice {inv.number}
        </Link>
        <PrintButton />
      </div>
      <header className="flex flex-wrap items-start justify-between gap-6 border-b border-border pb-5">
        <div>
          <Image src="/logo.png" alt="Madhaav Aesthetic" width={1812} height={868} className="mb-2 h-auto w-36" />
          <p className="font-semibold text-text">{business.legal_name || business.name}</p>
          <p className="text-sm text-text-muted">{branch.name}</p>
          {addr && <p className="max-w-sm text-xs text-text-muted">{addr}</p>}
          {branch.gstin && <p className="mt-1 font-mono text-xs text-text">GSTIN {branch.gstin}</p>}
        </div>
        <div className="text-right">
          <p className="font-display text-2xl text-text">Credit Note</p>
          <p className="mt-1 font-mono text-sm font-semibold text-text">{cn.number}</p>
          <p className="text-sm text-text-muted">{formatDate(cn.note_date)}</p>
          <p className="mt-2 text-xs text-text-muted">
            Against invoice <span className="font-mono">{inv.number}</span> dated {formatDate(inv.invoice_date)}
          </p>
        </div>
      </header>

      <section className="border-b border-border py-5 text-sm">
        <p className="eyebrow">Issued to</p>
        <p className="mt-1 font-semibold text-text">{patient.full_name}</p>
        <p className="font-mono text-xs text-text-muted">{patient.code}</p>
        {patient.phone && <p className="text-text-muted">{formatPhone(patient.phone)}</p>}
        <p className="mt-3 text-text">
          <span className="text-text-muted">Reason: </span>
          {cn.reason}
        </p>
      </section>

      <dl className="ml-auto mt-5 flex max-w-sm flex-col gap-1.5 text-sm">
        <Line label="Taxable value" v={cn.taxable_paise} />
        {inv.inter_state ? (
          <Line label="IGST" v={cn.igst_paise} />
        ) : (
          <>
            <Line label="CGST" v={cn.cgst_paise} />
            <Line label="SGST" v={cn.sgst_paise} />
          </>
        )}
        {cn.round_off_paise !== 0 && <Line label="Round off" v={cn.round_off_paise} />}
        <div className="mt-1 flex justify-between border-t border-border pt-2 text-base font-semibold text-text">
          <dt>Credit amount</dt>
          <dd className="tabular-nums">{formatINR(cn.amount_paise)}</dd>
        </div>
        {cn.to_due_paise > 0 && <Line label="Adjusted against balance due" v={cn.to_due_paise} />}
        {cn.to_wallet_paise > 0 && <Line label="Refunded to wallet" v={cn.to_wallet_paise} />}
      </dl>
      <p className="mt-4 text-xs text-text-muted">{amountInWords(cn.amount_paise)}</p>
      <p className="mt-6 text-[11px] text-text-faint">
        Issued {formatDateTime(cn.created_at)}
        {cn.creator ? ` by ${(cn.creator as { full_name: string }).full_name}` : ""}. Computer-generated credit note.
      </p>
    </Card>
  );
}

function Line({ label, v }: { label: string; v: number }) {
  return (
    <div className="flex justify-between text-text-muted">
      <dt>{label}</dt>
      <dd className="tabular-nums">{v < 0 ? `−${formatINR(-v)}` : formatINR(v)}</dd>
    </div>
  );
}
