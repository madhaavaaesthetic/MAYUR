import { NextResponse } from "next/server";
import { can, getStaffContext } from "@/lib/auth/staff";
import { reportByKey, toCsv } from "@/lib/reports/library";
import { resolveRange } from "@/lib/reports/range";
import { createClient } from "@/lib/supabase/server";

/** CSV export of a library report (opens in Excel). Needs the report's view permission plus an export permission. */
export async function GET(req: Request, { params }: { params: Promise<{ key: string }> }) {
  const ctx = await getStaffContext();
  if (!ctx) return new NextResponse("Sign in first", { status: 401 });
  const { key } = await params;
  const def = reportByKey(key);
  if (!def || (def.superOnly ? !ctx.isSuperAdmin : !can(ctx, def.perm[0], def.perm[1]))) return new NextResponse("Not found", { status: 404 });
  if (!(ctx.isSuperAdmin || can(ctx, "reports", "export") || can(ctx, def.perm[0], "export"))) return new NextResponse("You can view this report but not export it", { status: 403 });
  const url = new URL(req.url);
  const range = resolveRange({ range: url.searchParams.get("range") ?? undefined, from: url.searchParams.get("from") ?? undefined, to: url.searchParams.get("to") ?? undefined });
  const branchIds = ctx.activeBranch ? [ctx.activeBranch.id] : ctx.branches.map((b) => b.id);
  const result = await def.run({ supabase: await createClient(), from: range.from, to: range.to, branchIds, branches: ctx.branches });
  const name = `${def.key}_${def.snapshot ? "today" : `${range.from}_${range.to}`}${ctx.activeBranch ? `_${ctx.activeBranch.code}` : ""}.csv`;
  return new NextResponse(toCsv(result), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
