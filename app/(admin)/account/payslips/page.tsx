import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { ChevronRight } from "lucide-react";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { requireStaff } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "My payslips" };

/** Every staff member's own payslips (finalised cycles only; drafts stay with the admin). */
export default async function MyPayslipsPage() {
  const ctx = await requireStaff();
  const supabase = await createClient();
  const { data } = await supabase
    .from("payslips")
    .select("id, net_paise, status, paid_on, run:payroll_runs(period_start, period_end, status)")
    .eq("staff_id", ctx.staff.id)
    .order("id", { ascending: false })
    .limit(60);
  const slips = (data ?? []).filter((s) => (s.run as { status: string } | null)?.status !== "draft");
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader back={<BackLink href="/account">Your account</BackLink>} title="My payslips" />
      <Card>
        <CardHeader title="Salary" eyebrow="30-day pay cycles" />
        {slips.length ? (
          <ul className="divide-y divide-border">
            {slips.map((s) => {
              const run = s.run as { period_start: string; period_end: string };
              return (
                <li key={s.id}>
                  <Link href={`/payroll/slip/${s.id}`} className="group flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-shell">
                    <span>
                      <span className="block font-semibold text-text">
                        {formatDate(run.period_start)} – {formatDate(run.period_end)}
                      </span>
                      <span className="text-xs text-text-muted">{s.status === "paid" && s.paid_on ? `Paid ${formatDate(s.paid_on)}` : "Payment pending"}</span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="font-semibold tabular-nums">{formatINR(s.net_paise)}</span>
                      <Badge tone={s.status === "paid" ? "success" : "warning"}>{s.status === "paid" ? "Paid" : "Due"}</Badge>
                      <ChevronRight className="size-4 text-text-faint group-hover:text-text" aria-hidden />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState title="No payslips yet">Your payslip appears here once the clinic finalises a pay cycle.</EmptyState>
        )}
      </Card>
    </div>
  );
}
