"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";

type Result = { error?: string; ok?: string };
const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const paise = z.number().int().min(0).max(10_000_000_000);

/** Database messages raised with 23514 / 42501 / P0001 are written for staff; anything else gets a plain fallback. */
function msg(error: { message: string; code?: string } | null, fallback: string) {
  if (!error) return fallback;
  return ["23514", "42501", "P0001"].includes(error.code ?? "") ? error.message : fallback;
}

async function gate(action: "view" | "edit" | "approve") {
  const ctx = await requireStaff();
  return can(ctx, "payroll", action) ? ctx : null;
}
const DENIED: Result = { error: "You don't have permission for salaries." };

const salaryInput = z.object({
  staffId: uuid,
  effectiveFrom: day,
  monthlyGrossPaise: paise,
  pfPaise: paise,
  esiPaise: paise,
  professionalTaxPaise: paise,
  tdsPaise: paise,
  payMethod: z.enum(["bank", "upi", "cash", "cheque"]),
  bankName: z.string().trim().max(80),
  bankAccount: z.string().trim().regex(/^(\d{6,20})?$/, "Account number is 6–20 digits."),
  bankIfsc: z.string().trim().toUpperCase().regex(/^([A-Z]{4}0[A-Z0-9]{6})?$/, "IFSC looks like SBIN0001234."),
  upiId: z.string().trim().max(80),
  pan: z.string().trim().toUpperCase().regex(/^([A-Z]{5}\d{4}[A-Z])?$/, "PAN looks like ABCDE1234F."),
  uan: z.string().trim().regex(/^(\d{12})?$/, "UAN is 12 digits."),
  notes: z.string().trim().max(500),
});

export async function saveSalary(raw: z.infer<typeof salaryInput>): Promise<Result> {
  if (!(await gate("edit"))) return DENIED;
  const parsed = salaryInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the salary details." };
  const v = parsed.data;
  if (v.payMethod === "bank" && (!v.bankAccount || !v.bankIfsc)) return { error: "For bank transfer, enter the account number and IFSC." };
  if (v.payMethod === "upi" && !v.upiId) return { error: "Enter the UPI ID." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_staff_salary", {
    p_staff: v.staffId,
    p: {
      effective_from: v.effectiveFrom,
      monthly_gross_paise: v.monthlyGrossPaise,
      pf_paise: v.pfPaise,
      esi_paise: v.esiPaise,
      professional_tax_paise: v.professionalTaxPaise,
      tds_paise: v.tdsPaise,
      pay_method: v.payMethod,
      bank_name: v.bankName,
      bank_account: v.bankAccount,
      bank_ifsc: v.bankIfsc,
      upi_id: v.upiId,
      pan: v.pan,
      uan: v.uan,
      notes: v.notes,
    },
  });
  if (error) return { error: msg(error, "Couldn't save the salary.") };
  revalidatePath("/payroll");
  return { ok: "Salary saved." };
}

export async function createRun(branchId: string, start: string, payDate: string | null): Promise<Result> {
  if (!(await gate("edit"))) return DENIED;
  if (!uuid.safeParse(branchId).success || !day.safeParse(start).success) return { error: "Choose the first day of the cycle." };
  if (payDate && !day.safeParse(payDate).success) return { error: "Check the pay date." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_payroll_run", { p_branch: branchId, p_start: start, p_pay_date: (payDate || null) as unknown as string });
  if (error || !data) return { error: msg(error, "Couldn't start the payroll.") };
  revalidatePath("/payroll");
  redirect(`/payroll/${data}`);
}

const lineInput = z.array(z.object({ label: z.string().trim().min(1, "Name every addition and deduction.").max(60), paise })).max(20);
const slipInput = z.object({ lopDays: z.number().min(0).max(30), additions: lineInput, deductions: lineInput, notes: z.string().trim().max(500) });

export async function updateSlip(slipId: string, raw: z.infer<typeof slipInput>): Promise<Result> {
  if (!(await gate("edit"))) return DENIED;
  const parsed = slipInput.safeParse(raw);
  if (!parsed.success || !uuid.safeParse(slipId).success) return { error: parsed.error?.issues[0]?.message ?? "Check the payslip." };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_payslip", { p_slip: slipId, p: { lop_days: v.lopDays, additions: v.additions, deductions: v.deductions, notes: v.notes } });
  if (error) return { error: msg(error, "Couldn't save the payslip.") };
  revalidatePath("/payroll", "layout");
  return { ok: "Saved." };
}

export async function deleteRun(runId: string): Promise<Result> {
  if (!(await gate("edit"))) return DENIED;
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_payroll_run", { p_run: uuid.parse(runId) });
  if (error) return { error: msg(error, "Couldn't delete the payroll.") };
  revalidatePath("/payroll");
  redirect("/payroll");
}

export async function finalizeRun(runId: string): Promise<Result> {
  if (!(await gate("approve"))) return { error: "Only the clinic admin or a super admin can finalise salaries." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("finalize_payroll_run", { p_run: uuid.parse(runId) });
  if (error) return { error: msg(error, "Couldn't finalise the payroll.") };
  revalidatePath("/payroll", "layout");
  return { ok: "Finalised. Staff can now see their payslips." };
}

export async function paySlips(runId: string, slipId: string | null, paidOn: string, method: string, reference: string): Promise<Result> {
  if (!(await gate("approve"))) return { error: "Only the clinic admin or a super admin can record salary payments." };
  if (!day.safeParse(paidOn).success) return { error: "Enter the date it was paid." };
  if (!["bank", "upi", "cash", "cheque"].includes(method)) return { error: "Choose how it was paid." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("pay_payslips", {
    p_run: uuid.parse(runId),
    p_slip: (slipId ? uuid.parse(slipId) : null) as unknown as string,
    p_paid_on: paidOn,
    p_method: method,
    p_reference: reference.trim().slice(0, 80),
  });
  if (error) return { error: msg(error, "Couldn't record the payment.") };
  revalidatePath("/payroll", "layout");
  return { ok: `${data} payslip${data === 1 ? "" : "s"} marked paid.` };
}
