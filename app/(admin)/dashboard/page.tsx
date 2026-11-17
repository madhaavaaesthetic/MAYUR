import type { Metadata } from "next";
import Link from "next/link";
import { CircleAlert, Check, UserPlus, Users } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { formatDate, istStartOfDayIso } from "@/lib/utils";

export const metadata: Metadata = { title: "Dashboard" };

function Kpi({ label, value, tint }: { label: string; value: number | string; tint: string }) {
  return (
    <div className={`rounded-[var(--radius-card)] border border-border p-5 ${tint}`}>
      <p className="eyebrow">{label}</p>
      <p className="mt-2 font-display text-[28px] leading-none text-text tabular-nums">{value}</p>
    </div>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const ctx = await requireStaff();
  const { denied } = await searchParams;
  const supabase = await createClient();
  const branch = ctx.activeBranch;

  const todayIso = istStartOfDayIso();

  let patientsQuery = supabase.from("patients").select("id", { count: "exact", head: true }).eq("is_active", true);
  let todayQuery = supabase.from("patients").select("id", { count: "exact", head: true }).gte("created_at", todayIso);
  if (branch) {
    patientsQuery = patientsQuery.eq("registered_branch_id", branch.id);
    todayQuery = todayQuery.eq("registered_branch_id", branch.id);
  }

  const canSeePatients = can(ctx, "patients", "view");
  const [{ count: patientCount }, { count: todayCount }, { data: recent }] = canSeePatients
    ? await Promise.all([
        patientsQuery,
        todayQuery,
        (branch
          ? supabase.from("patients").select("id, code, full_name, created_at").eq("registered_branch_id", branch.id)
          : supabase.from("patients").select("id, code, full_name, created_at")
        )
          .order("created_at", { ascending: false })
          .limit(5),
      ])
    : [{ count: 0 }, { count: 0 }, { data: [] }];

  // Setup checklist for super admins: what still needs the clinic's input.
  let checklist: { done: boolean; text: string; href?: string }[] = [];
  if (ctx.isSuperAdmin) {
    const [{ data: branches }, { count: services }, { count: priced }, { data: staff }, { count: inactivePackages }] = await Promise.all([
      supabase.from("branches").select("name, gstin"),
      supabase.from("services").select("id", { count: "exact", head: true }).eq("is_active", true),
      supabase.from("service_branch_prices").select("service_id", { count: "exact", head: true }),
      supabase.from("staff_profiles").select("full_name, user_id").eq("is_active", true),
      supabase.from("packages").select("id", { count: "exact", head: true }).eq("is_active", false),
    ]);
    const noGstin = (branches ?? []).filter((b) => !b.gstin).map((b) => b.name);
    const noLogin = (staff ?? []).filter((s) => !s.user_id).map((s) => s.full_name);
    checklist = [
      { done: noGstin.length === 0, text: noGstin.length ? `Add GSTIN for ${noGstin.join(", ")}` : "GSTIN added for every branch", href: "/settings" },
      { done: (priced ?? 0) > 0, text: priced ? `${priced} branch prices set` : `Set branch prices for ${services ?? 0} services`, href: "/catalog" },
      { done: noLogin.length === 0, text: noLogin.length ? `Create logins for ${noLogin.join(", ")}` : "Every staff member has a login", href: "/staff" },
      { done: (inactivePackages ?? 0) === 0, text: inactivePackages ? `Review and activate ${inactivePackages} draft packages` : "All packages active", href: "/catalog" },
    ];
  }

  return (
    <>
      <PageHeader
        eyebrow={`${formatDate(new Date())} · ${branch ? branch.name : "All branches"}`}
        title={`Welcome, ${ctx.staff.fullName.split(" ").slice(0, 2).join(" ")}`}
        actions={
          can(ctx, "patients", "create") && (
            <Link href="/patients/new" className={buttonClass()}>
              <UserPlus className="size-4" aria-hidden /> Register patient
            </Link>
          )
        }
      />
      {denied && (
        <div className="mb-6">
          <FormMessage>You don&apos;t have permission to open that page.</FormMessage>
        </div>
      )}

      {canSeePatients && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Kpi label="Patients" value={patientCount ?? 0} tint="bg-blush/60" />
          <Kpi label="Registered today" value={todayCount ?? 0} tint="bg-[#E3EEF9]" />
          <Kpi label="Branches" value={ctx.branches.length} tint="bg-status-completed-tint" />
          <Kpi label="Your role" value={ctx.staff.roleLabel} tint="bg-status-checked-in-tint" />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {canSeePatients && (
          <Card>
            <CardHeader
              title="Recently registered"
              actions={
                <Link href="/patients" className="text-sm font-semibold text-primary hover:underline">
                  All patients
                </Link>
              }
            />
            {recent && recent.length > 0 ? (
              <ul className="divide-y divide-border">
                {recent.map((p) => (
                  <li key={p.id}>
                    <Link href={`/patients/${p.id}`} className="flex items-center justify-between px-5 py-3 hover:bg-shell">
                      <span className="font-semibold text-text">{p.full_name}</span>
                      <span className="font-mono text-xs text-text-muted">{p.code}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex items-center gap-3 px-5 py-8 text-sm text-text-muted">
                <Users className="size-5" aria-hidden /> No patients registered yet.
              </div>
            )}
          </Card>
        )}

        {ctx.isSuperAdmin && (
          <Card>
            <CardHeader eyebrow="Super admin" title="Setup checklist" />
            <ul className="divide-y divide-border">
              {checklist.map((item) => (
                <li key={item.text} className="flex items-center gap-3 px-5 py-3 text-sm">
                  {item.done ? (
                    <Check className="size-4 shrink-0 text-status-completed" aria-label="Done" />
                  ) : (
                    <CircleAlert className="size-4 shrink-0 text-ember" aria-label="To do" />
                  )}
                  {item.href && !item.done ? (
                    <Link href={item.href} className="text-text hover:text-primary hover:underline">
                      {item.text}
                    </Link>
                  ) : (
                    <span className="text-text-muted">{item.text}</span>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  );
}
