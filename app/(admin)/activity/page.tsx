import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";
import { AREA_LABELS, describe } from "@/lib/activity";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Activity log" };

const PAGE = 100;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type View = "me" | "center" | "all";

/**
 * Activity log. Everyone: their own changes. Center Head: everything done by the staff of her center(s).
 * Super admin: every change, filterable by center. The audit_logs RLS policy enforces the same scopes.
 */
export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; branch?: string; staff?: string; area?: string; from?: string; to?: string; page?: string }>;
}) {
  const ctx = await requireStaff();
  const sp = await searchParams;
  const canCenter = ctx.isSuperAdmin || can(ctx, "activity", "center");
  const views: { key: View; label: string }[] = [
    { key: "me", label: "My activity" },
    ...(canCenter && !ctx.isSuperAdmin ? [{ key: "center" as View, label: ctx.branches.length > 1 ? "My centers' staff" : "My center's staff" }] : []),
    ...(ctx.isSuperAdmin ? [{ key: "all" as View, label: "All centers" }] : []),
  ];
  const view: View = views.some((v) => v.key === sp.view) ? (sp.view as View) : ctx.isSuperAdmin ? "all" : canCenter ? "center" : "me";
  const branchId = view !== "me" && sp.branch && ctx.branches.some((b) => b.id === sp.branch) ? sp.branch : "";
  const staffId = view !== "me" && sp.staff && UUID.test(sp.staff) ? sp.staff : "";
  const area = sp.area && AREA_LABELS[sp.area] ? sp.area : "";
  const from = DATE.test(sp.from ?? "") ? sp.from! : "";
  const to = DATE.test(sp.to ?? "") ? sp.to! : "";
  const pageNo = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);

  const supabase = await createClient();

  // People the filters can pick from: the center's staff (Center Head) or everyone (super admin).
  let people: { id: string; full_name: string; home_branch_id: string; is_active: boolean }[] = [];
  let extra: { staff_id: string; branch_id: string }[] = [];
  if (view !== "me") {
    const [{ data: s }, { data: e }] = await Promise.all([
      supabase.from("staff_profiles").select("id, full_name, home_branch_id, is_active, role_key").order("full_name"),
      supabase.from("staff_branches").select("staff_id, branch_id"),
    ]);
    extra = e ?? [];
    const mine = new Set(ctx.branches.map((b) => b.id));
    people = (s ?? []).filter(
      (p) => ctx.isSuperAdmin || (p.role_key !== "super_admin" && (mine.has(p.home_branch_id) || extra.some((x) => x.staff_id === p.id && mine.has(x.branch_id)))),
    );
  }
  const worksAt = (branch: string) => people.filter((p) => p.home_branch_id === branch || extra.some((x) => x.staff_id === p.id && x.branch_id === branch)).map((p) => p.id);

  let q = supabase
    .from("audit_logs")
    .select("id, at, action, table_name, branch_id, before, after, actor_staff_id", { count: "exact" })
    .order("at", { ascending: false })
    .range((pageNo - 1) * PAGE, pageNo * PAGE - 1);
  if (view === "me") q = q.eq("actor_staff_id", ctx.staff.id);
  else if (view === "center") q = q.in("actor_staff_id", people.length ? people.map((p) => p.id) : [ctx.staff.id]);
  if (staffId) q = q.eq("actor_staff_id", staffId);
  if (branchId) {
    // Things done in that center, plus personal records (leave, attendance…) of the people who work there.
    const ids = worksAt(branchId);
    q = ids.length ? q.or(`branch_id.eq.${branchId},and(branch_id.is.null,actor_staff_id.in.(${ids.join(",")}))`) : q.eq("branch_id", branchId);
  }
  if (area) q = q.eq("table_name", area);
  if (from) q = q.gte("at", `${from}T00:00:00+05:30`);
  if (to) q = q.lt("at", new Date(new Date(`${to}T00:00:00+05:30`).getTime() + 86_400_000).toISOString());
  const { data: rows, count } = await q;

  const actorIds = [...new Set((rows ?? []).map((r) => r.actor_staff_id).filter(Boolean))] as string[];
  const known = new Map(people.map((p) => [p.id, p.full_name]));
  const missing = actorIds.filter((id) => !known.has(id));
  if (missing.length) {
    const { data } = await supabase.from("staff_profiles").select("id, full_name").in("id", missing);
    for (const a of data ?? []) known.set(a.id, a.full_name);
  }
  known.set(ctx.staff.id, ctx.staff.fullName);
  const branchName = new Map(ctx.branches.map((b) => [b.id, b.code]));
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const href = (patch: Record<string, string>) => {
    const p = new URLSearchParams({ view, branch: branchId, staff: staffId, area, from, to, page: "", ...patch });
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    return `/activity?${p}`;
  };

  return (
    <>
      <PageHeader
        eyebrow={view === "me" ? ctx.staff.fullName : view === "center" ? ctx.branches.map((b) => b.name).join(", ") : "Super admin"}
        title="Activity log"
      />
      {views.length > 1 && (
        <nav className="mb-4 flex flex-wrap gap-1 rounded-full bg-surface-sunken p-1 text-sm sm:w-fit" aria-label="Whose activity">
          {views.map((v) => (
            <Link key={v.key} href={`/activity?view=${v.key}`} aria-current={view === v.key ? "page" : undefined} className={cn("rounded-full px-3.5 py-1 font-semibold", view === v.key ? "bg-surface text-text shadow-sm" : "text-text-muted")}>
              {v.label}
            </Link>
          ))}
        </nav>
      )}
      <Card>
        <form className="flex flex-wrap items-end gap-3 border-b border-border p-4">
          <input type="hidden" name="view" value={view} />
          {view !== "me" && ctx.branches.length > 1 && (
            <Select name="branch" defaultValue={branchId} aria-label="Center" className="w-48">
              <option value="">{view === "all" ? "All centers" : "All my centers"}</option>
              {ctx.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}
          {view !== "me" && (
            <Select name="staff" defaultValue={staffId} aria-label="Staff member" className="w-52">
              <option value="">Everyone</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                  {p.is_active ? "" : " (inactive)"}
                </option>
              ))}
            </Select>
          )}
          <Select name="area" defaultValue={area} aria-label="Area" className="w-48">
            <option value="">All areas</option>
            {Object.entries(AREA_LABELS)
              .sort((a, b) => a[1].localeCompare(b[1]))
              .map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
          </Select>
          <label className="flex items-center gap-2 text-xs text-text-muted">
            From
            <Input type="date" name="from" defaultValue={from} className="h-10 w-40" />
          </label>
          <label className="flex items-center gap-2 text-xs text-text-muted">
            To
            <Input type="date" name="to" defaultValue={to} className="h-10 w-40" />
          </label>
          <button type="submit" className={buttonClass("secondary")}>
            Filter
          </button>
          <span className="ml-auto text-xs text-text-muted">
            {total.toLocaleString("en-IN")} entries · can&apos;t be edited or deleted
          </span>
        </form>
        {rows && rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-sunken text-left">
                <tr className="eyebrow !text-[11px]">
                  <th className="px-5 py-3 font-semibold">When</th>
                  {view !== "me" && <th className="px-5 py-3 font-semibold">Who</th>}
                  <th className="px-5 py-3 font-semibold">What</th>
                  <th className="px-5 py-3 font-semibold">Center</th>
                  <th className="px-5 py-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => {
                  const d = describe(r);
                  return (
                    <tr key={r.id} className="align-top hover:bg-shell">
                      <td className="whitespace-nowrap px-5 py-2.5 text-text-muted">{formatDateTime(r.at)}</td>
                      {view !== "me" && (
                        <td className="whitespace-nowrap px-5 py-2.5">
                          {r.actor_staff_id ? (
                            <Link href={href({ staff: r.actor_staff_id })} className="hover:text-primary hover:underline">
                              {known.get(r.actor_staff_id) ?? "Staff member"}
                            </Link>
                          ) : (
                            <span className="text-text-muted">System</span>
                          )}
                        </td>
                      )}
                      <td className="whitespace-nowrap px-5 py-2.5">
                        <Badge tone={r.action === "DELETE" ? "danger" : r.action === "INSERT" ? "success" : "info"}>{d.verb}</Badge> {d.area}
                      </td>
                      <td className="px-5 py-2.5">{(r.branch_id && branchName.get(r.branch_id)) ?? "—"}</td>
                      <td className="max-w-xl break-words px-5 py-2.5 text-xs text-text-muted">{d.detail}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No activity matches">{view === "me" ? "Changes you make in MAYUR appear here." : "Try another center, person or date."}</EmptyState>
        )}
        {pages > 1 && (
          <div className="flex items-center justify-between border-t border-border px-5 py-3 text-sm">
            <span className="text-text-muted">
              Page {pageNo} of {pages}
            </span>
            <span className="flex gap-2">
              {pageNo > 1 && (
                <Link href={href({ page: String(pageNo - 1) })} className={buttonClass("secondary", "sm")}>
                  Newer
                </Link>
              )}
              {pageNo < pages && (
                <Link href={href({ page: String(pageNo + 1) })} className={buttonClass("secondary", "sm")}>
                  Older
                </Link>
              )}
            </span>
          </div>
        )}
      </Card>
    </>
  );
}
