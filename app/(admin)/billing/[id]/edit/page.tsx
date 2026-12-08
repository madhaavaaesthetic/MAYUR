import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { can, requirePermission } from "@/lib/auth/staff";
import type { DraftLine } from "@/lib/invoice";
import { createClient } from "@/lib/supabase/server";
import { loadBillingCatalog } from "../../new/catalog";
import { InvoiceBuilder } from "../../new/invoice-builder";
import { invoiceEditBlock } from "../edit-rules";

export const metadata: Metadata = { title: "Edit invoice" };

/** Correct an unpaid invoice. The builder opens with the saved lines; the patient, branch, number and date stay fixed. */
export default async function EditInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("billing", "edit");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: inv } = await supabase
    .from("invoices")
    .select("id, number, branch_id, status, amount_paid_paise, credited_paise, revenue_source, salesperson_id, appointment_id, notes, patients(id, code, full_name, phone), invoice_items(id, sort, kind, ref_id, description, sac_code, qty, rate_paise, discount_label, discount_paise, gst_pct, gst_mode, taxable, performed_by)")
    .eq("id", id)
    .maybeSingle();
  if (!inv || !ctx.branches.some((b) => b.id === inv.branch_id)) notFound();

  const block = await invoiceEditBlock(supabase, inv);
  if (block) {
    return (
      <div className="mx-auto max-w-2xl">
        <BackLink href={`/billing/${inv.id}`}>{inv.number}</BackLink>
        <Card className="mt-4">
          <EmptyState title="This bill can't be edited">{block}</EmptyState>
        </Card>
      </div>
    );
  }

  const { catalog, consumables, staff, roundToRupee } = await loadBillingCatalog(supabase, ctx.branches.map((b) => b.id));
  const p = inv.patients as { id: string; code: string; full_name: string; phone: string | null };
  const items = [...((inv.invoice_items ?? []) as {
    sort: number; kind: string; ref_id: string | null; description: string; sac_code: string | null; qty: number; rate_paise: number;
    discount_label: string | null; discount_paise: number; gst_pct: number; gst_mode: string; taxable: boolean; performed_by: string | null;
  }[])].sort((a, b) => a.sort - b.sort);
  const lines: DraftLine[] = items.map((i) => {
    const pct = i.discount_label?.trim().endsWith("%") ? Number(i.discount_label.replace("%", "")) : null;
    return {
      kind: i.kind as DraftLine["kind"],
      refId: i.ref_id,
      description: i.description,
      sacCode: i.sac_code,
      qty: Number(i.qty),
      ratePaise: Number(i.rate_paise),
      discount: pct != null && pct > 0 ? { kind: "percent", pct } : i.discount_paise > 0 ? { kind: "amount", paise: Number(i.discount_paise) } : null,
      gstPct: Number(i.gst_pct),
      mode: i.gst_mode === "excl" ? "excl" : "incl",
      taxable: !!i.taxable,
      performedBy: i.performed_by,
    };
  });

  return (
    <>
      <BackLink href={`/billing/${inv.id}`}>{inv.number}</BackLink>
      <PageHeader eyebrow="Billing" title={`Edit invoice ${inv.number}`} description="Change items, quantities, rates, discounts, salesperson or notes. Allowed until a payment is taken." />
      <InvoiceBuilder
        branches={ctx.branches}
        initialBranchId={inv.branch_id}
        catalog={catalog}
        consumables={consumables}
        staff={staff}
        initialPatient={{ id: p.id, code: p.code, name: p.full_name, phone: p.phone }}
        initialLines={lines}
        appointmentId={inv.appointment_id}
        initialRevenueSource={inv.revenue_source}
        initialSalespersonId={inv.salesperson_id}
        roundToRupee={roundToRupee}
        canOverrideDiscount={can(ctx, "billing", "discount_override")}
        edit={{ invoiceId: inv.id, number: inv.number, notes: inv.notes }}
      />
    </>
  );
}
