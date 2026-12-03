import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { redirect } from "next/navigation";
import { Search, UserPlus } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { ageFrom, formatDate, formatPhone } from "@/lib/utils";

export const metadata: Metadata = { title: "Patients" };

const PAGE_SIZE = 25;

export default async function PatientsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; scope?: string }> }) {
  const ctx = await requirePermission("patients", "view");
  const { q = "", page = "1", scope } = await searchParams;
  const pageNo = Math.max(1, Number.parseInt(page, 10) || 1);
  // With one branch picked in the top bar, list that branch's patients (registered there or seen there);
  // "all" widens to every branch the person works at. Registered-only stays available.
  const multi = ctx.branches.length > 1 && !!ctx.activeBranch;
  const onlyBranch = scope === "branch" && ctx.activeBranch;
  const linkedBranch = multi && !onlyBranch && scope !== "all" ? ctx.activeBranch : null;

  const supabase = await createClient();

  // A booking reference (MA-BAM-201126-003, as shown on the website) opens that appointment directly.
  const bookingRef = q.trim().toUpperCase();
  if (/^MA-[A-Z0-9]{2,6}-\d{6}-\d{1,6}$/.test(bookingRef) && can(ctx, "appointments", "view")) {
    const { data: appt } = await supabase.from("appointments").select("id").eq("ref", bookingRef).maybeSingle();
    if (appt) redirect(`/appointments/${appt.id}`);
  }

  let query = supabase
    .from("patients")
    // Every patient has a patient_branches row for each branch they belong to (registered / visited / billed).
    .select("id, code, full_name, phone, gender, date_of_birth, is_active, created_at, branches!patients_registered_branch_id_fkey(code), patient_branches!inner(branch_id)", {
      count: "exact",
    })
    .order("created_at", { ascending: false })
    .range((pageNo - 1) * PAGE_SIZE, pageNo * PAGE_SIZE - 1);

  // Strip characters that have meaning in PostgREST filter syntax.
  const term = q.replace(/[,()*%\\"']/g, " ").trim();
  if (term) {
    const digits = term.replace(/\D/g, "");
    const filters = [`full_name.ilike.%${term}%`, `code.ilike.%${term}%`];
    if (digits.length >= 4) filters.push(`phone.ilike.%${digits.slice(-10)}%`);
    query = query.or(filters.join(","));
  }
  if (onlyBranch) query = query.eq("registered_branch_id", ctx.activeBranch!.id);
  if (linkedBranch) query = query.eq("patient_branches.branch_id", linkedBranch.id);

  const { data: patients, count } = await query;
  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const link = (p: number) => `/patients?${new URLSearchParams({ ...(q && { q }), ...(onlyBranch && { scope: "branch" }), ...(scope === "all" && { scope: "all" }), page: String(p) })}`;

  return (
    <>
      <PageHeader
        eyebrow={`${total} patient${total === 1 ? "" : "s"}`}
        title="Patients"
        actions={
          <>
            {can(ctx, "patients", "export") && (
              <a href={`/patients/export${onlyBranch ? "?scope=branch" : ""}`} className={buttonClass("secondary")}>
                Export CSV
              </a>
            )}
            {can(ctx, "patients", "create") && (
              <Link href="/patients/import" className={buttonClass("secondary")}>
                Import
              </Link>
            )}
            {can(ctx, "patients", "create") && (
              <Link href="/patients/new" className={buttonClass()}>
                <UserPlus className="size-4" aria-hidden /> Register patient
              </Link>
            )}
          </>
        }
      />

      <Card>
        <form className="flex flex-wrap items-center gap-3 border-b border-border p-4" role="search">
          <div className="relative min-w-60 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
            <label htmlFor="q" className="sr-only">
              Search
            </label>
            <input
              id="q"
              name="q"
              defaultValue={q}
              placeholder="Name, mobile number or patient code"
              className="h-10 w-full rounded-[var(--radius-control)] border border-border bg-shell pl-9 pr-3 text-sm focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/40"
            />
          </div>
          {ctx.activeBranch && (
            <label className="flex items-center gap-2 text-sm text-text-muted">
              <span className="sr-only">Show</span>
              <select name="scope" defaultValue={onlyBranch ? "branch" : linkedBranch || !multi ? "" : "all"} className="h-10 rounded-[var(--radius-control)] border border-border bg-shell px-2 text-sm">
                <option value="">{multi ? `Patients of ${ctx.activeBranch.name}` : "All patients"}</option>
                <option value="branch">Registered at {ctx.activeBranch.name} only</option>
                {multi && <option value="all">All my branches</option>}
              </select>
            </label>
          )}
          <button type="submit" className={buttonClass("secondary", "md")}>
            Search
          </button>
        </form>

        {patients && patients.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-sunken text-left">
                <tr className="eyebrow !text-[11px]">
                  <th className="px-5 py-3 font-semibold">Patient</th>
                  <th className="hidden px-5 py-3 font-semibold sm:table-cell">Code</th>
                  <th className="px-5 py-3 font-semibold">Mobile</th>
                  <th className="hidden px-5 py-3 font-semibold md:table-cell">Age / gender</th>
                  <th className="hidden px-5 py-3 font-semibold lg:table-cell">Branch</th>
                  <th className="hidden px-5 py-3 font-semibold lg:table-cell">Registered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {patients.map((p) => {
                  const age = ageFrom(p.date_of_birth);
                  const branch = p.branches as { code: string } | null;
                  return (
                    <tr key={p.id} className="hover:bg-shell">
                      <td className="px-5 py-3">
                        <Link href={`/patients/${p.id}`} className="font-semibold text-text hover:text-primary">
                          {p.full_name}
                        </Link>
                        {!p.is_active && (
                          <Badge tone="neutral" className="ml-2">
                            Inactive
                          </Badge>
                        )}
                        <span className="mt-0.5 block font-mono text-xs text-text-muted sm:hidden">{p.code}</span>
                      </td>
                      <td className="hidden whitespace-nowrap px-5 py-3 font-mono text-xs text-text-muted sm:table-cell">{p.code}</td>
                      <td className="whitespace-nowrap px-5 py-3 tabular-nums">{formatPhone(p.phone)}</td>
                      <td className="hidden px-5 py-3 text-text-muted md:table-cell">
                        {[age !== null ? `${age} y` : null, p.gender ? p.gender[0]!.toUpperCase() + p.gender.slice(1) : null].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td className="hidden px-5 py-3 lg:table-cell">{branch?.code ?? "—"}</td>
                      <td className="hidden whitespace-nowrap px-5 py-3 text-text-muted lg:table-cell">{formatDate(p.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title={term ? "No patients match that search" : "No patients yet"}
            action={
              can(ctx, "patients", "create") && (
                <Link href="/patients/new" className={buttonClass()}>
                  Register the first patient
                </Link>
              )
            }
          >
            {term ? "Try part of the name, the last digits of the mobile number, or the MAY- code." : "Registered patients appear here, newest first."}
          </EmptyState>
        )}

        {pages > 1 && (
          <nav className="flex items-center justify-between border-t border-border px-5 py-3 text-sm" aria-label="Pagination">
            <span className="text-text-muted">
              Page {pageNo} of {pages}
            </span>
            <div className="flex gap-2">
              {pageNo > 1 && (
                <Link href={link(pageNo - 1)} className={buttonClass("secondary", "sm")}>
                  Previous
                </Link>
              )}
              {pageNo < pages && (
                <Link href={link(pageNo + 1)} className={buttonClass("secondary", "sm")}>
                  Next
                </Link>
              )}
            </div>
          </nav>
        )}
      </Card>
    </>
  );
}
