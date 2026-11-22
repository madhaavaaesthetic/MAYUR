import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { Card, PageHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { can, requireStaff } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { reportByKey, type Col, type Row } from "@/lib/reports/library";
import { RANGE_PRESETS, resolveRange } from "@/lib/reports/range";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Report" };

function cell(c: Col, v: Row[string]) {
  if (v == null || v === "") return "—";
  switch (c.type) {
    case "inr":
      return formatINR(Number(v));
    case "pct":
      return `${v}%`;
    case "int":
      return Number(v).toLocaleString("en-IN");
    case "num":
      return Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 });
    case "date":
      return /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? formatDate(String(v)) : String(v);
    default:
      return String(v);
  }
}

export default async function ReportPage({ params, searchParams }: { params: Promise<{ key: string }>; searchParams: Promise<{ range?: string; from?: string; to?: string }> }) {
  const ctx = await requireStaff();
  const { key } = await params;
  const def = reportByKey(key);
  if (!def) notFound();
  if (def.superOnly ? !ctx.isSuperAdmin : !can(ctx, def.perm[0], def.perm[1])) notFound();
  const sp = await searchParams;
  const range = resolveRange(sp);
  const branchIds = ctx.activeBranch ? [ctx.activeBranch.id] : ctx.branches.map((b) => b.id);
  const supabase = await createClient();
  const result = await def.run({ supabase, from: range.from, to: range.to, branchIds, branches: ctx.branches });
  const canExport = can(ctx, "reports", "export") || can(ctx, def.perm[0], "export") || ctx.isSuperAdmin;
  const qs = range.active === "custom" ? `from=${range.from}&to=${range.to}` : `range=${range.active}`;
  const numeric = (c: Col) => c.type && c.type !== "text" && c.type !== "date";

  return (
    <>
      <PageHeader
        eyebrow={`${def.group} · ${ctx.activeBranch?.name ?? "all my branches"}`}
        title={def.title}
        actions={
          <span className="flex items-center gap-4">
            {canExport && (
              <a href={`/reports/library/${def.key}/csv?${qs}`} className={buttonClass("secondary", "sm")}>
                <Download className="size-4" aria-hidden /> Excel / CSV
              </a>
            )}
            <Link href="/reports/library" className="text-sm font-semibold text-peacock hover:underline">
              ← All reports
            </Link>
          </span>
        }
      />
      <p className="-mt-3 mb-4 text-sm text-text-muted">{def.description}</p>
      {def.snapshot ? (
        <p className="mb-4 text-xs font-semibold uppercase tracking-wide text-text-muted">As of today</p>
      ) : (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {RANGE_PRESETS.map((p) => (
            <Link key={p.key} href={`/reports/library/${def.key}?range=${p.key}`} className={cn("rounded-full px-3 py-1 text-xs font-semibold", range.active === p.key ? "bg-primary text-white" : "bg-surface-sunken text-text hover:bg-border")}>
              {p.label}
            </Link>
          ))}
          <form action={`/reports/library/${def.key}`} className="flex items-center gap-1.5">
            <Input type="date" name="from" defaultValue={range.from} aria-label="From" className="h-8 w-36 text-xs" />
            <span className="text-xs text-text-muted">to</span>
            <Input type="date" name="to" defaultValue={range.to} aria-label="To" className="h-8 w-36 text-xs" />
            <button type="submit" className={buttonClass("secondary", "sm")}>
              Apply
            </button>
          </form>
          <span className="text-xs text-text-muted">
            {formatDate(range.from)} – {formatDate(range.to)}
          </span>
        </div>
      )}
      {result.note && <p className="mb-3 text-sm text-text-muted">{result.note}</p>}
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-text-muted">
              <tr>
                {result.columns.map((c, i) => (
                  <th key={c.key} className={cn("whitespace-nowrap py-2 pr-3", i === 0 && "pl-5", numeric(c) && "text-right")}>
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {result.rows.slice(0, 2000).map((r, n) => (
                <tr key={n} className="hover:bg-surface-sunken">
                  {result.columns.map((c, i) => (
                    <td key={c.key} className={cn("py-2 pr-3", i === 0 && "pl-5", numeric(c) && "text-right tabular-nums")}>
                      {cell(c, r[c.key] ?? null)}
                    </td>
                  ))}
                </tr>
              ))}
              {!result.rows.length && (
                <tr>
                  <td colSpan={result.columns.length} className="px-5 py-6 text-text-muted">
                    No data for this period.
                  </td>
                </tr>
              )}
            </tbody>
            {result.totals && result.rows.length > 0 && (
              <tfoot className="border-t-2 border-border font-semibold">
                <tr>
                  {result.columns.map((c, i) => (
                    <td key={c.key} className={cn("py-2 pr-3", i === 0 && "pl-5", numeric(c) && "text-right tabular-nums")}>
                      {result.totals![c.key] == null ? "" : cell(c, result.totals![c.key]!)}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        {result.rows.length > 2000 && <p className="px-5 py-3 text-xs text-text-muted">Showing the first 2,000 of {result.rows.length} rows; download the CSV for all.</p>}
      </Card>
    </>
  );
}
