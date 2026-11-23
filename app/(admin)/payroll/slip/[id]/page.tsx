import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/ui/back-link";
import { Card } from "@/components/ui/card";
import { DocumentFooter, MadhaavLetterhead } from "@/components/brand/madhaav";
import { PrintButton } from "@/app/(admin)/billing/invoice-actions";
import { PAY_METHODS } from "@/config/payroll";
import { amountInWords } from "@/lib/invoice";
import { can, requireStaff } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatPhone } from "@/lib/utils";

export const metadata: Metadata = { title: "Payslip" };

type MoneyLine = { label: string; paise: number };

/**
 * Printable payslip on the clinic letterhead. Row-level security decides who sees it: payroll staff for
 * their branches, and the employee themselves once the cycle is finalised.
 */
export default async function PayslipPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireStaff();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: p } = await supabase
    .from("payslips")
    .select("*, run:payroll_runs(period_start, period_end, pay_date, status), staff:staff_profiles!payslips_staff_id_fkey(full_name, employee_code, joined_on, roles(label)), salary:staff_salaries(pan, uan, bank_name, bank_account), branches(name, address, phone, email)")
    .eq("id", id)
    .maybeSingle();
  if (!p) notFound();
  const [{ data: biz }] = await Promise.all([supabase.from("businesses").select("name, legal_name").eq("id", p.business_id).maybeSingle()]);
  const run = p.run as { period_start: string; period_end: string; pay_date: string | null; status: string };
  const staff = p.staff as { full_name: string; employee_code: string | null; joined_on: string | null; roles: { label: string } | null };
  const sal = p.salary as { pan: string | null; uan: string | null; bank_name: string | null; bank_account: string | null } | null;
  const br = p.branches as { name: string; address: Record<string, string | null> | null; phone: string | null; email: string | null };
  const addr = [br.address?.line1, br.address?.locality, br.address?.city, br.address?.state, br.address?.postal_code].filter(Boolean).join(", ");
  const adds = (p.additions ?? []) as MoneyLine[];
  const deds = (p.deductions ?? []) as MoneyLine[];
  const own = p.staff_id === ctx.staff.id;
  const back = can(ctx, "payroll", "view") && !own ? { href: `/payroll/${p.run_id}`, label: "Pay cycle" } : { href: "/account/payslips", label: "My payslips" };

  const Row = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => (
    <div className={`flex justify-between gap-4 py-1.5 ${strong ? "border-t border-border font-semibold" : ""}`}>
      <span className={strong ? "" : "text-text-muted"}>{k}</span>
      <span className="tabular-nums">{v}</span>
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between print:hidden">
        <BackLink href={back.href}>{back.label}</BackLink>
        <PrintButton />
      </div>
      <Card className="theme-madhaav p-6 md:p-8 print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-primary/70 pb-4">
          <MadhaavLetterhead legalName={biz?.legal_name || biz?.name || "Madhaav Aesthetic"} branchName={br.name} address={addr} contact={[br.phone ? formatPhone(br.phone) : null, br.email].filter(Boolean).join(" · ")} />
          <div className="text-right text-sm">
            <p className="font-display text-2xl text-primary">Payslip</p>
            <p className="font-semibold">
              {formatDate(run.period_start)} – {formatDate(run.period_end)}
            </p>
            {run.status === "draft" && <p className="mt-1 text-xs font-semibold text-status-scheduled">DRAFT · not final</p>}
          </div>
        </header>

        <section className="mt-5 grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">
          <Row k="Name" v={staff.full_name} />
          <Row k="Employee code" v={staff.employee_code ?? "—"} />
          <Row k="Designation" v={staff.roles?.label ?? "—"} />
          <Row k="Date of joining" v={staff.joined_on ? formatDate(staff.joined_on) : "—"} />
          <Row k="PAN" v={sal?.pan ?? "—"} />
          <Row k="UAN" v={sal?.uan ?? "—"} />
          <Row k="Days in cycle / employed" v={`30 / ${p.employed_days}`} />
          <Row k="Paid days" v={`${Number(p.paid_days)}${Number(p.lop_days) ? ` (${Number(p.lop_days)} unpaid)` : ""}`} />
        </section>

        <section className="mt-6 grid gap-6 text-sm sm:grid-cols-2">
          <div>
            <p className="eyebrow mb-1">Earnings</p>
            <Row k="Monthly salary" v={formatINR(p.monthly_gross_paise)} />
            <Row k={`Earned for ${Number(p.paid_days)} days`} v={formatINR(p.earned_paise)} />
            {adds.map((a, i) => (
              <Row key={i} k={a.label} v={formatINR(a.paise)} />
            ))}
            <Row k="Total earnings" v={formatINR(p.earned_paise + p.additions_paise)} strong />
          </div>
          <div>
            <p className="eyebrow mb-1">Deductions</p>
            {deds.length ? deds.map((d, i) => <Row key={i} k={d.label} v={formatINR(d.paise)} />) : <Row k="None" v="—" />}
            <Row k="Total deductions" v={formatINR(p.deductions_paise)} strong />
          </div>
        </section>

        <div className="mt-6 flex flex-wrap items-baseline justify-between gap-3 rounded-[var(--radius-control)] bg-primary-tint px-4 py-3">
          <span className="font-semibold">Net pay</span>
          <span className="font-figure text-2xl tabular-nums text-primary">{formatINR(p.net_paise)}</span>
          <span className="w-full text-xs text-text-muted">{amountInWords(Math.max(0, p.net_paise))}</span>
        </div>

        <p className="mt-4 text-sm text-text-muted">
          {p.status === "paid"
            ? `Paid on ${p.paid_on ? formatDate(p.paid_on) : "—"} by ${PAY_METHODS[p.pay_method as keyof typeof PAY_METHODS] ?? p.pay_method}${p.pay_reference ? ` (ref ${p.pay_reference})` : ""}${sal?.bank_account ? ` to ${sal.bank_name ?? "bank"} account ••${sal.bank_account.slice(-4)}` : ""}.`
            : run.pay_date
              ? `To be paid on ${formatDate(run.pay_date)}.`
              : "Payment pending."}
        </p>
        {p.notes && <p className="mt-2 text-sm">{p.notes}</p>}
        <DocumentFooter note="Per-day pay is the monthly salary ÷ 30. This is a computer-generated payslip and does not need a signature." />
      </Card>
    </div>
  );
}
