import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { InvoiceDocument } from "@/components/billing/invoice-document";
import { PrintButton } from "@/app/(admin)/billing/invoice-actions";
import { BackLink } from "@/components/ui/back-link";
import { loadInvoiceDoc } from "@/lib/invoice-doc";
import { requirePatient } from "@/lib/portal";
import { createAdminClient } from "@/lib/supabase/admin";
import { PayBillButton } from "../../pay-button";
import { razorpayConfigured } from "@/lib/integrations/razorpay";
import { formatINR } from "@/lib/money";

export const metadata: Metadata = { title: "Invoice · Madhaav Aesthetic", robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * The patient's own invoice, on the clinic's letterhead, with payments, EMI schedule and credit notes.
 * The active profile (self or a linked family member) is resolved by requirePatient; the invoice is read
 * with the service client only after checking it belongs to that profile and is not void.
 */
export default async function PortalInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePatient();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const admin = createAdminClient();
  const { data: owner } = await admin.from("invoices").select("patient_id, status").eq("id", id).maybeSingle();
  if (!owner || owner.patient_id !== me.patientId || owner.status === "void") notFound();
  const doc = await loadInvoiceDoc(admin, id);
  if (!doc) notFound();
  const due = doc.inv.balance_paise;

  return (
    <div className="theme-madhaav min-h-screen bg-shell px-4 py-6 text-text print:bg-white print:p-0">
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <BackLink href="/p/bills">My bills</BackLink>
          <div className="flex items-center gap-2">
            {due >= 100 && (
              <div className="text-right">
                <p className="text-xs text-text-muted">{formatINR(due)} due</p>
              </div>
            )}
            <PrintButton />
          </div>
        </div>
        {due >= 100 && (
          <div className="mb-4 print:hidden">
            <PayBillButton invoiceId={doc.inv.id} amountPaise={due} enabled={razorpayConfigured()} />
          </div>
        )}
        <div className="overflow-x-auto rounded-[var(--radius-card)] bg-white p-5 shadow-[var(--shadow-card)] sm:p-8 print:overflow-visible print:p-0 print:shadow-none">
          <InvoiceDocument doc={doc} />
        </div>
      </div>
    </div>
  );
}
