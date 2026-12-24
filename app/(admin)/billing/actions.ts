"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { MANUAL_METHODS } from "@/config/billing";
import { can, requireStaff } from "@/lib/auth/staff";
import { creditNoteSplit, GstError } from "@/lib/gst";
import { invoicePayload, type DraftLine } from "@/lib/invoice";
import { createPaymentLink, razorpayConfigured, RazorpayError } from "@/lib/integrations/razorpay";
import { activateInvoicePackages } from "@/lib/package-activation";
import { createClient } from "@/lib/supabase/server";
import { once } from "@/lib/once";

const uuid = z.string().uuid();

/** Messages raised by the billing functions are written for staff; constraint/internal errors are not. */
function friendly(error: { message: string; code?: string } | null, fallback: string) {
  if (!error) return fallback;
  if (/violates check constraint/.test(error.message)) return /balance_paise_check/.test(error.message) ? "Not enough wallet balance." : fallback;
  if (["23514", "42501", "P0001"].includes(error.code ?? "")) return error.message;
  return fallback;
}

const discount = z
  .union([
    z.object({ kind: z.literal("percent"), pct: z.number().min(0).max(100) }),
    z.object({ kind: z.literal("amount"), paise: z.number().int().min(0) }),
  ])
  .nullable();

const line = z.object({
  kind: z.enum(["service", "package", "consultation", "product", "other"]),
  refId: uuid.nullable(),
  description: z.string().trim().min(1, "Every line needs a description").max(200),
  sacCode: z.string().regex(/^\d{4,8}$/).nullable(),
  qty: z.number().positive().max(10000),
  ratePaise: z.number().int().min(0).max(1e11),
  discount,
  gstPct: z.number().min(0).max(40),
  mode: z.enum(["incl", "excl"]),
  taxable: z.boolean(),
  performedBy: uuid.nullable(),
});

const invoiceInput = z.object({
  branchId: uuid,
  patientId: uuid,
  appointmentId: uuid.nullable(),
  revenueSource: z.string().trim().min(1, "Choose a revenue source").max(60),
  salespersonId: uuid.nullable(),
  notes: z.string().trim().max(500).nullable(),
  lines: z.array(line).min(1, "Add at least one line").max(200),
  payNow: z.boolean(),
  prescriptionId: uuid.nullable().optional(),
  quotationId: uuid.nullable().optional(),
  shopOrderId: uuid.nullable().optional(),
});
export type InvoiceInput = z.infer<typeof invoiceInput>;

/**
 * Highest discount % allowed per line: the most specific cap (service/package → category → global), and never more
 * than the limit for the person's job (Settings key billing.role_discount_pct, from the clinic's form).
 */
async function discountCaps(lines: DraftLine[], roleKey: string) {
  const supabase = await createClient();
  const [{ data: caps }, { data: svc }, { data: pkg }, { data: roleCaps }] = await Promise.all([
    supabase.from("discount_caps").select("scope, ref_id, max_percent"),
    supabase.from("services").select("id, category_id").in("id", lines.filter((l) => l.kind === "service" && l.refId).map((l) => l.refId!)),
    supabase.from("packages").select("id, category_id").in("id", lines.filter((l) => l.kind === "package" && l.refId).map((l) => l.refId!)),
    supabase.from("settings").select("value").is("branch_id", null).eq("key", "billing.role_discount_pct").maybeSingle(),
  ]);
  const rc = (roleCaps?.value as Record<string, number> | null)?.[roleKey];
  const roleCap = typeof rc === "number" && rc >= 0 ? rc : null;
  const cap = (scope: string, id: string | null | undefined) => caps?.find((c) => c.scope === scope && c.ref_id === (id ?? null))?.max_percent;
  const global = cap("global", null);
  const category = new Map([...(svc ?? []), ...(pkg ?? [])].map((r) => [r.id, r.category_id]));
  return lines.map((l) => {
    const own = l.refId ? cap(l.kind === "package" ? "package" : "service", l.refId) : undefined;
    const cat = l.refId ? cap("category", category.get(l.refId)) : undefined;
    const v = own ?? cat ?? global;
    const item = v == null ? null : Number(v);
    return item == null ? roleCap : roleCap == null ? item : Math.min(item, roleCap);
  });
}

async function billingSettings() {
  const supabase = await createClient();
  const { data } = await supabase.from("settings").select("value").is("branch_id", null).eq("key", "billing.round_to_rupee").maybeSingle();
  return { roundToRupee: data?.value !== false };
}

/** Saves a new invoice once, even if the request arrives twice (see lib/once.ts). */
export async function createInvoice(raw: InvoiceInput & { submitKey?: string }): Promise<{ error?: string }> {
  const { submitKey, ...input } = raw;
  return once("invoice.create", submitKey, input, () => saveNewInvoice(input));
}

async function saveNewInvoice(raw: InvoiceInput): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "billing", "create")) return { error: "You don't have permission to create invoices." };
  const parsed = invoiceInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the invoice." };
  const input = parsed.data;
  if (!ctx.branches.some((b) => b.id === input.branchId)) return { error: "You don't have access to that branch." };

  // Discount caps (override needs billing.discount_override).
  if (!can(ctx, "billing", "discount_override")) {
    const caps = await discountCaps(input.lines, ctx.staff.roleKey);
    for (const [i, l] of input.lines.entries()) {
      const gross = Math.round(l.qty * l.ratePaise);
      const pct = !l.discount || !gross ? 0 : l.discount.kind === "percent" ? l.discount.pct : (l.discount.paise / gross) * 100;
      const max = caps[i];
      if (max != null && pct > max + 1e-9) return { error: `"${l.description}": discount is above the ${max}% limit. Ask a manager to approve it.` };
    }
  }

  let payload;
  try {
    payload = invoicePayload(input.lines, input, { interState: false, ...(await billingSettings()) });
  } catch (e) {
    return { error: e instanceof GstError ? e.message : "Couldn't calculate the invoice." };
  }

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_invoice", { p_header: payload.p_header, p_items: payload.p_items });
  // The same bill was saved moments ago (double click, or someone else billing the same visit): open that one.
  if (error?.code === "23505" && error.hint?.startsWith("duplicate_invoice:")) redirect(`/billing/${error.hint.slice("duplicate_invoice:".length)}?dup=1`);
  if (error || !id) return { error: friendly(error, "Couldn't save the invoice.") };

  // Pharmacy: dispensing a prescription links the invoice to it (and closes any dispense task).
  if (input.prescriptionId) {
    await supabase.rpc("mark_prescription_dispensed", { p_rx: input.prescriptionId, p_invoice: id });
    revalidatePath("/pharmacy");
  }
  // From a patient-portal shop order: the order is collected with this invoice.
  if (input.shopOrderId) {
    await supabase.rpc("link_shop_order_invoice", { p_order: input.shopOrderId, p_invoice: id });
    revalidatePath("/pharmacy");
  }
  // From a quotation: mark it converted (and the enquiry won).
  if (input.quotationId) {
    await supabase.rpc("set_quotation_status", { p_quotation: input.quotationId, p_status: "converted", p_invoice: id });
    revalidatePath("/enquiries");
  }

  // Packages on the invoice start today; if that fails the invoice page offers "Start package".
  let packageNote = "";
  if (input.lines.some((l) => l.kind === "package")) {
    const { data: inv } = await supabase.from("invoices").select("invoice_date").eq("id", id).single();
    const res = await activateInvoicePackages(id, inv?.invoice_date ?? new Date().toISOString().slice(0, 10));
    if (res.errors.length) packageNote = "pkg=retry";
  }
  revalidatePath("/billing");
  revalidatePath(`/patients/${input.patientId}`);
  const qs = [input.payNow && payload.totals.totalPaise > 0 ? "pay=1" : "", packageNote].filter(Boolean).join("&");
  redirect(`/billing/${id}${qs ? `?${qs}` : ""}`);
}

/** Starts the packages on an invoice that weren't started yet (retry / older invoices). */
export async function startInvoicePackages(invoiceId: string): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "billing", "create")) return { error: "You don't have permission to do this." };
  const supabase = await createClient();
  const { data: inv } = await supabase.from("invoices").select("invoice_date, patient_id").eq("id", uuid.parse(invoiceId)).maybeSingle();
  if (!inv) return { error: "Invoice not found." };
  const res = await activateInvoicePackages(invoiceId, inv.invoice_date);
  revalidatePath(`/billing/${invoiceId}`);
  revalidatePath(`/patients/${inv.patient_id}`);
  return res.errors.length ? { error: res.errors.join("; ") } : {};
}

const splitInput = z.object({
  method: z.enum(MANUAL_METHODS as [string, ...string[]]),
  amountPaise: z.number().int().positive("Amounts must be more than zero").max(1_000_000_000),
  txnRef: z.string().trim().max(80).nullable(),
});

const emiInput = z.object({
  provider: z.string().trim().min(2, "Choose the EMI provider").max(60),
  referenceNo: z.string().trim().min(3, "Enter the EMI loan / application reference number").max(60),
  tenureMonths: z.number().int().min(1).max(60),
  emiPaise: z.number().int().positive("Enter the monthly EMI amount").max(1_000_000_000),
  interestPct: z.number().min(0).max(60),
  processingFeePaise: z.number().int().min(0).max(100_000_000),
  firstDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the first instalment date"),
  notes: z.string().trim().max(300),
});

type PaymentInput = {
  branchId: string;
  patientId: string;
  invoiceId: string | null;
  splits: { method: string; amountPaise: number; txnRef: string | null }[];
  notes: string | null;
  emi?: z.input<typeof emiInput> | null;
};

/** Records a payment once, even if the request arrives twice. */
export async function recordPayment(raw: PaymentInput & { submitKey?: string }): Promise<{ error?: string; receipt?: string }> {
  const { submitKey, ...input } = raw;
  return once("payment.record", submitKey, input, () => savePayment(input));
}

async function savePayment(raw: {
  branchId: string;
  patientId: string;
  invoiceId: string | null;
  splits: { method: string; amountPaise: number; txnRef: string | null }[];
  notes: string | null;
  emi?: z.input<typeof emiInput> | null;
}): Promise<{ error?: string; receipt?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "billing", "create")) return { error: "You don't have permission to take payments." };
  const splits = z.array(splitInput).min(1, "Add a payment method").max(10).safeParse(raw.splits);
  if (!splits.success) return { error: splits.error.issues[0]?.message };
  const emiLines = splits.data.filter((s) => s.method === "emi");
  if (emiLines.length) {
    // EMI: reception, accountant and managers (billing.edit); one EMI line, against an invoice, with its details.
    if (!can(ctx, "billing", "edit")) return { error: "Only reception, accounts or a manager can set up EMI." };
    if (!raw.invoiceId) return { error: "EMI can only be used against an invoice." };
    if (emiLines.length > 1) return { error: "Use one EMI line only." };
    const emi = emiInput.safeParse(raw.emi);
    if (!emi.success) return { error: emi.error.issues[0]?.message ?? "Fill in the EMI details." };
    const supabase = await createClient();
    const { data: paymentId, error } = await supabase.rpc("record_payment_with_emi", {
      p_branch: uuid.parse(raw.branchId),
      p_patient: uuid.parse(raw.patientId),
      p_invoice: uuid.parse(raw.invoiceId),
      p_splits: splits.data.map((s) => ({ method: s.method, amount_paise: s.amountPaise, txn_ref: s.method === "emi" ? emi.data.referenceNo : s.txnRef })),
      p_emi: {
        provider: emi.data.provider,
        reference_no: emi.data.referenceNo,
        tenure_months: emi.data.tenureMonths,
        emi_paise: emi.data.emiPaise,
        interest_pct: emi.data.interestPct,
        processing_fee_paise: emi.data.processingFeePaise,
        first_due_date: emi.data.firstDueDate,
        notes: emi.data.notes,
      },
      p_notes: raw.notes?.trim().slice(0, 300) || (null as unknown as string),
    });
    if (error || !paymentId) return { error: friendly(error, "Couldn't record the EMI payment.") };
    const { data: pay } = await supabase.from("payments").select("receipt_number").eq("id", paymentId).single();
    revalidatePath(`/billing/${raw.invoiceId}`);
    revalidatePath("/billing");
    revalidatePath(`/patients/${raw.patientId}`);
    return { receipt: pay?.receipt_number };
  }
  // Accountant SOP 7.2: verify every digital payment by its transaction reference.
  const unverified = splits.data.find((s) => ["upi", "card", "bank"].includes(s.method) && (s.txnRef ?? "").length < 4);
  if (unverified) return { error: `Enter the ${unverified.method.toUpperCase()} transaction reference (UTR / approval code) to confirm the payment went through.` };
  const supabase = await createClient();
  const { data: paymentId, error } = await supabase.rpc("record_payment", {
    p_branch: uuid.parse(raw.branchId),
    p_patient: uuid.parse(raw.patientId),
    p_invoice: raw.invoiceId ? uuid.parse(raw.invoiceId) : (null as unknown as string),
    p_splits: splits.data.map((s) => ({ method: s.method, amount_paise: s.amountPaise, txn_ref: s.txnRef })),
    p_notes: raw.notes?.trim().slice(0, 300) || (null as unknown as string),
  });
  if (error || !paymentId) return { error: friendly(error, "Couldn't record the payment.") };
  const { data: pay } = await supabase.from("payments").select("receipt_number").eq("id", paymentId).single();
  if (raw.invoiceId) revalidatePath(`/billing/${raw.invoiceId}`);
  revalidatePath("/billing");
  revalidatePath(`/patients/${raw.patientId}`);
  return { receipt: pay?.receipt_number };
}

export async function reversePayment(paymentId: string, reason: string): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "billing", "approve")) return { error: "Only a manager can reverse payments." };
  if (!reason.trim()) return { error: "Give a reason." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("reverse_payment", { p_payment: uuid.parse(paymentId), p_reason: reason.trim().slice(0, 300) });
  if (error) return { error: friendly(error, "Couldn't reverse the payment.") };
  revalidatePath("/billing", "layout");
  revalidatePath("/patients", "layout");
  return {};
}

export async function voidInvoice(invoiceId: string, reason: string): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "billing", "approve")) return { error: "Only a manager can void invoices." };
  if (!reason.trim()) return { error: "Give a reason." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("void_invoice", { p_invoice: uuid.parse(invoiceId), p_reason: reason.trim().slice(0, 300) });
  if (error) return { error: friendly(error, "Couldn't void the invoice.") };
  revalidatePath("/billing", "layout");
  return {};
}

/** Credit note for part or all of an invoice; GST split by lib/gst.ts in proportion to what's left. */
export async function createCreditNote(invoiceId: string, amountPaise: number, reason: string, submitKey?: string): Promise<{ error?: string; id?: string }> {
  return once("credit_note.create", submitKey, { invoiceId, amountPaise, reason }, () => saveCreditNote(invoiceId, amountPaise, reason));
}

async function saveCreditNote(invoiceId: string, amountPaise: number, reason: string): Promise<{ error?: string; id?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "billing", "refund")) return { error: "Only a manager can issue credit notes." };
  if (!reason.trim()) return { error: "Give a reason." };
  const supabase = await createClient();
  const id = uuid.parse(invoiceId);
  const [{ data: inv }, { data: prev }] = await Promise.all([
    supabase.from("invoices").select("taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, credited_paise, patient_id").eq("id", id).maybeSingle(),
    supabase.from("credit_notes").select("taxable_paise, cgst_paise, sgst_paise, igst_paise").eq("invoice_id", id),
  ]);
  if (!inv) return { error: "Invoice not found." };
  const used = (k: "taxable_paise" | "cgst_paise" | "sgst_paise" | "igst_paise") => (prev ?? []).reduce((s, c) => s + c[k], 0);

  let split;
  try {
    split = creditNoteSplit(amountPaise, {
      taxablePaise: inv.taxable_paise - used("taxable_paise"),
      cgstPaise: inv.cgst_paise - used("cgst_paise"),
      sgstPaise: inv.sgst_paise - used("sgst_paise"),
      igstPaise: inv.igst_paise - used("igst_paise"),
      totalPaise: inv.total_paise - inv.credited_paise,
    });
  } catch (e) {
    return { error: e instanceof GstError ? e.message : "Couldn't calculate the credit note." };
  }
  const { data: noteId, error } = await supabase.rpc("create_credit_note", {
    p_invoice: id,
    p_split: {
      amount_paise: split.amountPaise,
      taxable_paise: split.taxablePaise,
      cgst_paise: split.cgstPaise,
      sgst_paise: split.sgstPaise,
      igst_paise: split.igstPaise,
      round_off_paise: split.roundOffPaise,
    },
    p_reason: reason.trim().slice(0, 300),
  });
  if (error || !noteId) return { error: friendly(error, "Couldn't create the credit note.") };
  revalidatePath(`/billing/${id}`);
  revalidatePath("/billing");
  revalidatePath(`/patients/${inv.patient_id}`);
  return { id: noteId };
}

/** Razorpay payment link for an invoice's balance (or an advance when invoiceId is null). */
export async function createPaymentLinkAction(input: { branchId: string; patientId: string; invoiceId: string | null; amountPaise: number }): Promise<{ error?: string; url?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "billing", "create")) return { error: "You don't have permission to request payments." };
  if (!razorpayConfigured()) return { error: "Online payments aren't connected yet. Ask the admin to add the Razorpay keys." };
  const supabase = await createClient();
  const { data: patient } = await supabase.from("patients").select("full_name, phone, email, code").eq("id", uuid.parse(input.patientId)).maybeSingle();
  if (!patient) return { error: "Patient not found." };

  let description = `Advance for ${patient.full_name} (${patient.code})`;
  let base = `ADV-${patient.code}`;
  if (input.invoiceId) {
    const { data: inv } = await supabase.from("invoices").select("number, balance_paise, status").eq("id", uuid.parse(input.invoiceId)).maybeSingle();
    if (!inv || inv.status === "void") return { error: "Invoice not found." };
    if (input.amountPaise > inv.balance_paise) return { error: "That's more than the balance due." };
    description = `Invoice ${inv.number} · Madhaav Aesthetic`;
    base = inv.number;
  }
  const referenceId = `${base}-${Date.now().toString(36)}`.slice(-40);
  try {
    const link = await createPaymentLink({
      amountPaise: input.amountPaise,
      referenceId,
      description,
      customer: { name: patient.full_name, contact: patient.phone, email: patient.email },
      notes: { patient_code: patient.code, ...(input.invoiceId ? { invoice_id: input.invoiceId } : {}) },
      expireBySeconds: Math.floor(Date.now() / 1000) + 7 * 24 * 3600,
    });
    const { error } = await supabase.rpc("register_payment_link", {
      p_branch: uuid.parse(input.branchId),
      p_patient: uuid.parse(input.patientId),
      p_invoice: input.invoiceId ?? (null as unknown as string),
      p_amount_paise: input.amountPaise,
      p_rzp_link_id: link.id,
      p_reference_id: link.reference_id,
      p_short_url: link.short_url,
    });
    if (error) return { error: friendly(error, "The link was created but couldn't be saved. Don't send it; try again.") };
    if (input.invoiceId) revalidatePath(`/billing/${input.invoiceId}`);
    return { url: link.short_url };
  } catch (e) {
    return { error: e instanceof RazorpayError ? e.message : "Couldn't create the payment link." };
  }
}

export async function closeDay(branchId: string, day: string): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "billing", "approve")) return { error: "Only a manager can close the day." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "Invalid date." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_day", { p_branch: uuid.parse(branchId), p_day: day });
  if (error) return { error: friendly(error, "Couldn't close the day.") };
  revalidatePath("/billing");
  return {};
}

export async function adjustWallet(patientId: string, amountPaise: number, remarks: string, submitKey?: string): Promise<{ error?: string }> {
  return once("wallet.adjust", submitKey, { patientId, amountPaise, remarks }, () => saveWalletAdjustment(patientId, amountPaise, remarks));
}

async function saveWalletAdjustment(patientId: string, amountPaise: number, remarks: string): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "billing", "approve")) return { error: "Only a manager can adjust wallets." };
  if (!Number.isSafeInteger(amountPaise) || amountPaise === 0) return { error: "Enter an amount." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("adjust_wallet", { p_patient: uuid.parse(patientId), p_amount_paise: amountPaise, p_kind: "adjustment", p_remarks: remarks.trim().slice(0, 300) });
  if (error) return { error: friendly(error, "Couldn't adjust the wallet.") };
  revalidatePath(`/patients/${patientId}`);
  return {};
}

/** Daily financial closure (Accountant SOP 7.3) — required before the day can be closed. */
export async function prepareDayClose(
  branchId: string,
  day: string,
  input: { cashCountedRupees: string; digital: boolean; invoices: boolean; discounts: boolean; packages: boolean; pending: boolean; handedTo: string; note: string },
): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "billing", "edit")) return { error: "Only accounts or the Center Head prepare the day closure." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { error: "Invalid date." };
  const counted = Math.round(Number(input.cashCountedRupees) * 100);
  if (!Number.isFinite(counted) || counted < 0 || input.cashCountedRupees.trim() === "") return { error: "Enter the cash you counted." };
  if (!(input.digital && input.invoices && input.discounts && input.packages && input.pending)) return { error: "Confirm every check in the list." };
  if (!input.handedTo.trim()) return { error: "Who was the cash handed over to?" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("prepare_day_close", {
    p_branch: uuid.parse(branchId),
    p_day: day,
    p: {
      cash_counted_paise: counted,
      digital_verified: input.digital,
      invoices_reviewed: input.invoices,
      discounts_refunds_reviewed: input.discounts,
      packages_reviewed: input.packages,
      pending_reviewed: input.pending,
      cash_handed_to: input.handedTo.trim().slice(0, 120),
      discrepancy_note: input.note.trim().slice(0, 500),
    },
  });
  if (error) {
    // The table's check constraint (difference needs a note) surfaces as a bare 23514 on day_close_checks.
    const noteMissing = /discrepancy_note|cash_counted_paise = cash_expected/.test(error.message) || (error.code === "23514" && /day_close_checks/.test(error.message));
    return { error: noteMissing ? "The counted cash differs from the system. Explain the difference in the note." : friendly(error, "Couldn't save the closure.") };
  }
  revalidatePath("/billing");
  return {};
}

export async function waiveBilling(appointmentId: string, reason: string): Promise<{ error?: string }> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("waive_billing", { p_appointment: uuid.parse(appointmentId), p_reason: reason.slice(0, 300) });
  if (error) return { error: friendly(error, "Couldn't record the reason.") };
  revalidatePath("/billing");
  return {};
}

/** Mark an EMI instalment paid / missed / due (billing.edit) or waived (billing.approve). */
export async function updateEmiInstalment(raw: { id: string; status: string; paidOn: string; reference: string; note: string }): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  const status = z.enum(["due", "paid", "missed", "waived"]).safeParse(raw.status);
  if (!status.success) return { error: "Choose a status." };
  if (!can(ctx, "billing", status.data === "waived" ? "approve" : "edit")) return { error: "You don't have permission to update EMI instalments." };
  if (status.data === "paid" && !/^\d{4}-\d{2}-\d{2}$/.test(raw.paidOn)) return { error: "Enter the date it was paid." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_emi_installment", {
    p_installment: uuid.parse(raw.id),
    p_status: status.data,
    p_paid_on: (status.data === "paid" ? raw.paidOn : null) as string,
    p_reference: raw.reference.trim().slice(0, 80),
    p_note: raw.note.trim().slice(0, 300),
  });
  if (error) return { error: friendly(error, "Couldn't update the instalment.") };
  revalidatePath("/billing", "layout");
  return {};
}

/** Managers close (foreclosed) or cancel (entered by mistake) an EMI plan. */
export async function closeEmiPlan(planId: string, status: "closed" | "cancelled", reason: string): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "billing", "approve")) return { error: "Only a manager can close or cancel an EMI plan." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("close_emi_plan", { p_plan: uuid.parse(planId), p_status: status, p_reason: reason.trim().slice(0, 300) });
  if (error) return { error: friendly(error, "Couldn't update the EMI plan.") };
  revalidatePath("/billing", "layout");
  return {};
}

/**
 * Correct an unpaid invoice (lines, discounts, salesperson, revenue source, notes). Same discount caps and
 * GST maths as creating one; the database refuses once there is a payment, credit note, started package,
 * open payment link or paid incentive, and keeps the old version with the reason.
 */
export async function updateInvoice(invoiceId: string, reason: string, raw: InvoiceInput): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "billing", "edit")) return { error: "You don't have permission to edit invoices." };
  const id = uuid.safeParse(invoiceId);
  if (!id.success) return { error: "Invoice not found." };
  const why = String(reason ?? "").trim().slice(0, 500);
  if (why.length < 3) return { error: "Say why the bill is being changed." };
  const parsed = invoiceInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the invoice." };
  const input = parsed.data;

  const supabase = await createClient();
  const { data: inv } = await supabase.from("invoices").select("id, branch_id, patient_id, appointment_id, inter_state").eq("id", id.data).maybeSingle();
  if (!inv) return { error: "Invoice not found." };

  if (!can(ctx, "billing", "discount_override")) {
    const caps = await discountCaps(input.lines, ctx.staff.roleKey);
    for (const [i, l] of input.lines.entries()) {
      const gross = Math.round(l.qty * l.ratePaise);
      const pct = !l.discount || !gross ? 0 : l.discount.kind === "percent" ? l.discount.pct : (l.discount.paise / gross) * 100;
      const max = caps[i];
      if (max != null && pct > max + 1e-9) return { error: `"${l.description}": discount is above the ${max}% limit. Ask a manager to approve it.` };
    }
  }

  let payload;
  try {
    // Branch, patient and appointment always come from the saved invoice, never from the form.
    payload = invoicePayload(input.lines, { ...input, branchId: inv.branch_id, patientId: inv.patient_id, appointmentId: inv.appointment_id }, { interState: inv.inter_state, ...(await billingSettings()) });
  } catch (e) {
    return { error: e instanceof GstError ? e.message : "Couldn't calculate the invoice." };
  }

  const { error } = await supabase.rpc("update_invoice", { p_invoice: inv.id, p_header: payload.p_header, p_items: payload.p_items, p_reason: why });
  if (error) return { error: friendly(error, "Couldn't save the changes.") };
  revalidatePath("/billing");
  revalidatePath(`/billing/${inv.id}`);
  revalidatePath(`/patients/${inv.patient_id}`);
  redirect(`/billing/${inv.id}?edited=1`);
}
