import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/types";

type Db = SupabaseClient<Database>;

type Address = { line1?: string | null; locality?: string | null; city?: string | null; state?: string | null; postal_code?: string | null };

/**
 * Everything printed on an invoice: header, lines, payments (with how they were paid), EMI plans and
 * credit notes. Staff pages pass their RLS client; the portal passes the server client after it has
 * checked the invoice belongs to the signed-in patient.
 */
export async function loadInvoiceDoc(db: Db, id: string) {
  const { data: inv } = await db
    .from("invoices")
    .select(
      "*, branches(name, code, gstin, address, phone, email), patients(id, code, full_name, phone, email), salesperson:staff_profiles!invoices_salesperson_id_fkey(full_name), creator:staff_profiles!invoices_created_by_fkey(full_name), invoice_items(*), appointments(ref)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!inv) return null;

  const [{ data: payments }, { data: business }, { data: credits }, { data: plans }] = await Promise.all([
    db
      .from("payments")
      .select("id, receipt_number, amount_paise, received_at, status, notes, reversal_reason, payment_splits(method, amount_paise, txn_ref), receiver:staff_profiles!payments_received_by_fkey(full_name)")
      .eq("invoice_id", inv.id)
      .order("received_at"),
    db.from("businesses").select("name, legal_name").eq("id", inv.business_id).single(),
    db.from("credit_notes").select("id, number, note_date, amount_paise, to_wallet_paise, reason").eq("invoice_id", inv.id).order("number"),
    db
      .from("emi_plans")
      .select("*, emi_installments(id, seq, due_date, amount_paise, status, paid_on, reference, note)")
      .eq("invoice_id", inv.id)
      .order("created_at"),
  ]);

  const branch = inv.branches as { name: string; code: string; gstin: string | null; address: Address; phone: string | null; email: string | null };
  const items = [...((inv.invoice_items ?? []) as InvoiceLine[])].sort((a, b) => a.sort - b.sort);
  return {
    inv,
    branch,
    address: [branch.address?.line1, branch.address?.locality, branch.address?.city, branch.address?.state, branch.address?.postal_code].filter(Boolean).join(", "),
    patient: inv.patients as { id: string; code: string; full_name: string; phone: string | null; email: string | null },
    items,
    payments: (payments ?? []) as InvoicePayment[],
    business: business ?? { name: "Madhaav Aesthetic", legal_name: null },
    credits: credits ?? [],
    plans: ((plans ?? []) as EmiPlan[]).map((p) => ({ ...p, emi_installments: [...(p.emi_installments ?? [])].sort((a, b) => a.seq - b.seq) })),
  };
}

export type InvoiceDoc = NonNullable<Awaited<ReturnType<typeof loadInvoiceDoc>>>;

export type InvoiceLine = {
  id: string;
  sort: number;
  description: string;
  sac_code: string | null;
  qty: number;
  rate_paise: number;
  discount_label: string | null;
  discount_paise: number;
  gst_pct: number;
  taxable_paise: number;
  cgst_paise: number;
  sgst_paise: number;
  igst_paise: number;
  total_paise: number;
};

export type InvoicePayment = {
  id: string;
  receipt_number: string;
  amount_paise: number;
  received_at: string;
  status: string;
  notes: string | null;
  reversal_reason: string | null;
  payment_splits: { method: string; amount_paise: number; txn_ref: string | null }[];
  receiver: { full_name: string } | null;
};

export type EmiInstalment = { id: string; seq: number; due_date: string; amount_paise: number; status: string; paid_on: string | null; reference: string | null; note: string | null };

export type EmiPlan = {
  id: string;
  provider: string;
  reference_no: string;
  financed_paise: number;
  down_payment_paise: number;
  tenure_months: number;
  emi_paise: number;
  interest_pct: number;
  processing_fee_paise: number;
  first_due_date: string;
  status: string;
  closed_reason: string | null;
  notes: string | null;
  branch_id: string;
  patient_id: string;
  emi_installments: EmiInstalment[];
};
