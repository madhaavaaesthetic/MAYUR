import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "@/components/ui/link";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { buttonClass } from "@/components/ui/button";
import { PAY_METHODS, RUN_STATUS } from "@/config/payroll";
import { can, requirePermission } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";
import { PayForm, RunActions, SlipEditor } from "../widgets";

export const metadata: Metadata = { title: "Pay cycle" };

type Att = { tracked?: boolean; present?: number; paid_leave?: number; unpaid_leave?: number; absent?: number; off_days?: number; holidays?: number };
type MoneyLine = { label: string; paise: number };

/** One 30-day pay cycle for a branch: every payslip, adjustments while draft, then finalise and record payment. */
export default async function PayrollRunPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("payroll", "view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: run } = await supabase.from("payroll_runs").select("*, branches(name)").eq("id", id).maybeSingle();
  if (!run) notFound();
  const { data: slips } = await supabase
    .from("payslips")
    .select("*, staff:staff_profiles!payslips_staff_id_fkey(full_name, employee_code, role_key), salary:staff_salaries(pay_method, bank_account, upi_id)")
    .eq("run_id", run.id)
    .order("id");
  const canEdit = can(ctx, "payroll", "edit") && run.status === "draft";
  const canApprove = can(ctx, "payroll", "approve");
  const st = RUN_STATUS[run.status as keyof typeof RUN_STATUS];
  const list = slips ?? [];
  const total = list.reduce((s, x) => s + x.net_paise, 0);
  const pending = list.filter((x) => x.status === "pending");

  return (
    <>
      <PageHeader
        back={<BackLink href="/payroll">Salaries</BackLink>}
        title={`${formatDate(run.period_start)} – ${formatDate(run.period_end)}`}
        description={`${(run.branches as { name: string } | null)?.name ?? ""} · 30-day cycle${run.pay_date ? ` · pay date ${formatDate(run.pay_date)}` : ""}`}
        actions={<RunActions runId={run.id} status={run.status} canEdit={can(ctx, "payroll", "edit")} canApprove={canApprove} />}
      />

      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-xs text-text-muted">Status</p>
          <Badge tone={st?.tone ?? "neutral"} className="mt-1.5">
            {st?.label ?? run.status}
          </Badge>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-text-muted">Take-home, all staff</p>
          <p className="mt-1 font-figure text-2xl tabular-nums">{formatINR(total)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-text-muted">{run.status === "draft" ? "Payslips" : "Still to pay"}</p>
          <p className="mt-1 font-figure text-2xl tabular-nums">{run.status === "draft" ? list.length : `${pending.length} · ${formatINR(pending.reduce((s, x) => s + x.net_paise, 0))}`}</p>
        </Card>
      </div>

      {run.status === "draft" && (
        <p className="mb-4 rounded-[var(--radius-control)] bg-primary-tint px-4 py-2.5 text-sm">
          Check each payslip: <strong>Adjust</strong> unpaid days, bonuses or advances. When it&apos;s right, <strong>Finalise</strong>: payslips lock and staff can see theirs under My account.
        </p>
      )}
      {run.status === "finalized" && canApprove && pending.length > 1 && (
        <div className="mb-4 flex justify-end">
          <PayForm runId={run.id} slipId={null} label={`Mark all ${pending.length} as paid`} />
        </div>
      )}

      <Card>
        <CardHeader title="Payslips" />
        {list.length ? (
          <ul className="divide-y divide-border">
            {list.map((p) => {
              const staff = p.staff as { full_name: string; employee_code: string | null; role_key: string } | null;
              const sal = p.salary as { pay_method: string; bank_account: string | null; upi_id: string | null } | null;
              const att = (p.attendance ?? {}) as Att;
              const adds = (p.additions ?? []) as MoneyLine[];
              const deds = (p.deductions ?? []) as MoneyLine[];
              return (
                <li key={p.id} className="grid gap-3 px-5 py-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,2fr)_auto]">
                  <div className="min-w-0">
                    <p className="font-semibold text-text">{staff?.full_name}</p>
                    <p className="text-xs text-text-muted">
                      {formatINR(p.monthly_gross_paise)} a month · {formatINR(Math.round(p.monthly_gross_paise / 30))} a day
                    </p>
                    <p className="mt-1 text-xs text-text-muted">
                      {att.tracked ? `${att.present} days present` : "Attendance not recorded"}
                      {att.paid_leave ? ` · ${att.paid_leave} paid leave` : ""}
                      {att.unpaid_leave ? ` · ${att.unpaid_leave} unpaid leave` : ""}
                      {att.absent ? ` · ${att.absent} absent` : ""}
                    </p>
                  </div>
                  <div className="text-sm">
                    <p>
                      <span className="tabular-nums">{Number(p.paid_days)}</span> of {p.employed_days} days paid
                      {Number(p.lop_days) > 0 && <span className="text-text-muted"> ({Number(p.lop_days)} unpaid)</span>} ·{" "}
                      <span className="tabular-nums">{formatINR(p.earned_paise)}</span>
                    </p>
                    {adds.length > 0 && <p className="text-xs text-status-completed">+ {adds.map((a) => `${a.label} ${formatINR(a.paise)}`).join(", ")}</p>}
                    {deds.length > 0 && <p className="text-xs text-text-muted">− {deds.map((d) => `${d.label} ${formatINR(d.paise)}`).join(", ")}</p>}
                    {p.notes && <p className="mt-1 text-xs italic text-text-muted">{p.notes}</p>}
                    {canEdit && (
                      <SlipEditor
                        slipId={p.id}
                        employedDays={p.employed_days}
                        lopDays={Number(p.lop_days)}
                        lopSuggested={Number(p.lop_suggested)}
                        additions={adds}
                        deductions={deds}
                        notes={p.notes}
                        grossPaise={p.monthly_gross_paise}
                      />
                    )}
                  </div>
                  <div className="flex flex-col items-end gap-1.5 text-right">
                    <p className={`font-figure text-xl tabular-nums ${p.net_paise < 0 ? "text-destructive" : ""}`}>{formatINR(p.net_paise)}</p>
                    {p.status === "paid" ? (
                      <p className="text-xs text-status-completed">
                        Paid {p.paid_on ? formatDate(p.paid_on) : ""} · {PAY_METHODS[p.pay_method as keyof typeof PAY_METHODS] ?? p.pay_method}
                        {p.pay_reference ? ` · ${p.pay_reference}` : ""}
                      </p>
                    ) : run.status !== "draft" ? (
                      <p className="text-xs text-text-muted">
                        To pay by {PAY_METHODS[(sal?.pay_method ?? "bank") as keyof typeof PAY_METHODS]}
                        {sal?.bank_account ? ` ••${sal.bank_account.slice(-4)}` : sal?.upi_id ? ` · ${sal.upi_id}` : ""}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap justify-end gap-2">
                      <Link href={`/payroll/slip/${p.id}`} className={buttonClass("ghost", "xs")}>
                        Payslip
                      </Link>
                      {run.status === "finalized" && p.status === "pending" && canApprove && <PayForm runId={run.id} slipId={p.id} label="Mark paid" defaultMethod={sal?.pay_method} />}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState title="No payslips">Nobody based at this branch had a salary set for these dates. Set salaries on the Staff salaries tab, delete this draft and start it again.</EmptyState>
        )}
      </Card>
    </>
  );
}
