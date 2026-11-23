import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { can, requireStaff } from "@/lib/auth/staff";
import { REPORTS } from "@/lib/reports/library";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Report library" };

/** PRD §6.14 report library: every report the signed-in person may open, by area. */
export default async function ReportLibraryPage() {
  const ctx = await requireStaff();
  const mine = REPORTS.filter((r) => (r.superOnly ? ctx.isSuperAdmin : can(ctx, r.perm[0], r.perm[1])));
  const groups = [...new Set(mine.map((r) => r.group))];
  return (
    <>
      <PageHeader
        eyebrow="Reports"
        title="Report library"
        actions={
          can(ctx, "reports", "view") ? (
            <span className="flex flex-wrap gap-2">
              <Link href="/reports" className={buttonClass("secondary", "sm")}>
                Financial summary
              </Link>
              <Link href="/reports/daily" className={buttonClass("secondary", "sm")}>
                Daily report
              </Link>
              <Link href="/reports/monthly" className={buttonClass("secondary", "sm")}>
                Monthly summary
              </Link>
            </span>
          ) : undefined
        }
      />
      {!mine.length && <EmptyState title="No reports for your role" />}
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {groups.map((g) => (
          <Card key={g}>
            <CardHeader title={g} />
            <ul className="divide-y divide-border">
              {mine
                .filter((r) => r.group === g)
                .map((r) => (
                  <li key={r.key}>
                    <Link href={`/reports/library/${r.key}`} className="block px-5 py-3 hover:bg-surface-sunken">
                      <span className="text-sm font-semibold text-text">{r.title}</span>
                      <span className="block text-xs text-text-muted">{r.description}</span>
                    </Link>
                  </li>
                ))}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}
