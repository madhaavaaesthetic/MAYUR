import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { ChevronRight } from "lucide-react";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { requirePermission, can } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDate } from "@/lib/utils";
import { PAY_METHODS, RUN_STATUS } from "@/config/payroll";
import { NewRunForm, SalaryEditor, type SalaryInitial } from "./widgets";

export const metadata: Metadata = { title: "Salaries" };

const addDays = (d: string, n: number) => new Date(new Date(`${d}T12:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);

/** Staff salaries on a 30-day cycle: pay cycles per branch, and each person's salary profile. */
export default async function PayrollPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const ctx = await requirePermission("payroll", "view");
  const { tab: rawTab } = await searchParams;
  const tab = rawTab === "salaries" ? "salaries" : "cycles";
  const branch = ctx.activeBranch;
  const canEdit = can(ctx, "payroll", "edit");

  if (!branch) {
    return (
      <>
        <PageHeader title="Salaries" description="30-day pay cycles and staff salary profiles" />
        <Card>
          <EmptyState title="Choose a branch">Pick a branch in the top bar. Each branch runs its own pay cycle for the staff based there.</EmptyState>
        </Card>
      </>
    );
  }

  const supabase = await createClient();
  const tabs = (
    <div className="mb-4 flex w-fit flex-wrap gap-1 rounded-full bg-surface-sunken p-1 text-sm">
      {(
        [
          ["cycles", "Pay cycles"],
          ["salaries", "Staff salaries"],
        ] as const
      ).map(([k, l]) => (
        <Link key={k} href={k === "cycles" ? "/payroll" : "/payroll?tab=salaries"} aria-current={tab === k ? "page" : undefined} className={cn("rounded-full px-3.5 py-1 font-semibold", tab === k ? "bg-surface text-text shadow-sm" : "text-text-muted")}>
          {l}
        </Link>
      ))}
    </div>
  );

  if (tab === "salaries") {
    const { data: staff } = await supabase
      .from("staff_profiles")
      .select("id, full_name, role_key, employee_code, joined_on, roles(label)")
      .eq("home_branch_id", branch.id)
      .eq("is_active", true)
      .order("full_name");
    const ids = (staff ?? []).map((s) => s.id);
    const { data: salaries } = ids.length
      ? await supabase.from("staff_salaries").select("*").in("staff_id", ids).order("effective_from", { ascending: false })
      : { data: [] };
    const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
    const current = new Map<string, NonNullable<typeof salaries>[number]>();
    for (const s of salaries ?? []) if (!current.has(s.staff_id) && s.effective_from <= today) current.set(s.staff_id, s);
    for (const s of salaries ?? []) if (!current.has(s.staff_id)) current.set(s.staff_id, s); // only a future-dated salary
    const missing = (staff ?? []).filter((s) => !current.has(s.id)).length;
    return (
      <>
        <PageHeader title="Salaries" description={`${branch.name} · staff whose home branch is here`} />
        {tabs}
        <Card>
          <CardHeader title={`${(staff ?? []).length} staff`} eyebrow={missing ? `${missing} without a salary yet: they are left out of pay cycles until one is set` : "Everyone has a salary set"} />
          {(staff ?? []).length ? (
            <ul className="divide-y divide-border">
              {(staff ?? []).map((s) => {
                const sal = current.get(s.id);
                const ded = sal ? sal.pf_paise + sal.esi_paise + sal.professional_tax_paise + sal.tds_paise : 0;
                const initial: SalaryInitial | null = sal
                  ? {
                      effectiveFrom: sal.effective_from,
                      monthlyGrossPaise: sal.monthly_gross_paise,
                      pfPaise: sal.pf_paise,
                      esiPaise: sal.esi_paise,
                      professionalTaxPaise: sal.professional_tax_paise,
                      tdsPaise: sal.tds_paise,
                      payMethod: sal.pay_method as SalaryInitial["payMethod"],
                      bankName: sal.bank_name ?? "",
                      bankAccount: sal.bank_account ?? "",
                      bankIfsc: sal.bank_ifsc ?? "",
                      upiId: sal.upi_id ?? "",
                      pan: sal.pan ?? "",
                      uan: sal.uan ?? "",
                      notes: sal.notes ?? "",
                    }
                  : null;
                return (
                  <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4">
                    <div className="min-w-0">
                      <p className="font-semibold text-text">
                        {s.full_name} {s.employee_code && <span className="font-mono text-xs text-text-faint">{s.employee_code}</span>}
                      </p>
                      <p className="text-xs text-text-muted">{(s.roles as { label: string } | null)?.label ?? s.role_key}</p>
                      {sal ? (
                        <p className="mt-1 text-sm">
                          <span className="font-semibold tabular-nums">{formatINR(sal.monthly_gross_paise)}</span>
                          <span className="text-text-muted">
                            {" "}
                            a month{ded ? ` · ${formatINR(ded)} deductions` : ""} · {PAY_METHODS[sal.pay_method as keyof typeof PAY_METHODS]}
                            {sal.bank_account ? ` ••${sal.bank_account.slice(-4)}` : ""} · from {formatDate(sal.effective_from)}
                          </span>
                        </p>
                      ) : (
                        <Badge tone="warning" className="mt-1">
                          No salary set
                        </Badge>
                      )}
                    </div>
                    {canEdit && <SalaryEditor staffId={s.id} staffName={s.full_name} initial={initial} />}
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState title="No staff based here">Staff appear here once their home branch is {branch.name}.</EmptyState>
          )}
        </Card>
      </>
    );
  }

  const { data: runs } = await supabase
    .from("payroll_runs")
    .select("id, period_start, period_end, pay_date, status, payslips(net_paise, status)")
    .eq("branch_id", branch.id)
    .order("period_start", { ascending: false })
    .limit(36);
  const last = runs?.[0];
  const firstOfMonth = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }).slice(0, 8) + "01";
  const suggestedStart = last ? addDays(last.period_end, 1) : firstOfMonth;

  return (
    <>
      <PageHeader title="Salaries" description={`${branch.name} · 30-day pay cycles (per-day pay = monthly salary ÷ 30)`} />
      {tabs}
      {canEdit && (
        <Card className="mb-5">
          <CardHeader title="Start a pay cycle" eyebrow="Payslips are prepared for every staff member with a salary; unpaid days are suggested from leave and attendance" />
          <div className="p-5">
            <NewRunForm branchId={branch.id} suggestedStart={suggestedStart} />
          </div>
        </Card>
      )}
      <Card>
        <CardHeader title="Pay cycles" />
        {(runs ?? []).length ? (
          <ul className="divide-y divide-border">
            {(runs ?? []).map((r) => {
              const slips = (r.payslips ?? []) as { net_paise: number; status: string }[];
              const st = RUN_STATUS[r.status as keyof typeof RUN_STATUS];
              const paid = slips.filter((x) => x.status === "paid").length;
              return (
                <li key={r.id}>
                  <Link href={`/payroll/${r.id}`} className="group flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-shell">
                    <span>
                      <span className="block font-semibold text-text">
                        {formatDate(r.period_start)} – {formatDate(r.period_end)}
                      </span>
                      <span className="text-xs text-text-muted">
                        {slips.length} payslip{slips.length === 1 ? "" : "s"}
                        {r.status === "finalized" ? ` · ${paid} paid` : ""}
                        {r.pay_date ? ` · pay date ${formatDate(r.pay_date)}` : ""}
                      </span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="font-semibold tabular-nums">{formatINR(slips.reduce((s, x) => s + x.net_paise, 0))}</span>
                      <Badge tone={st?.tone ?? "neutral"}>{st?.label ?? r.status}</Badge>
                      <ChevronRight className="size-4 text-text-faint group-hover:text-text" aria-hidden />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState title="No pay cycles yet">Set salaries on the Staff salaries tab, then start the first cycle above.</EmptyState>
        )}
      </Card>
    </>
  );
}
