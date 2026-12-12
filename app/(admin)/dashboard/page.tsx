import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { CircleAlert, Check, UserPlus, Users } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { formatDate, istStartOfDayIso } from "@/lib/utils";
import { APPOINTMENT_STATUSES, type AppointmentStatus } from "@/config/statuses";
import { RolePanels } from "@/components/dashboard/role-panels";

export const metadata: Metadata = { title: "Dashboard" };

function Kpi({ label, value, tint }: { label: string; value: number | string; tint: string }) {
  return (
    <div className={`rounded-[var(--radius-card)] border border-border p-3.5 sm:p-5 ${tint}`}>
      <p className="eyebrow">{label}</p>
      <p className="mt-2 font-figure text-[22px] leading-none text-text tabular-nums sm:text-[28px]">{value}</p>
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
  // Every query below is independent: start them together so the page waits for one round trip, not three.
  const patientsBatch = canSeePatients
    ? Promise.all([
        patientsQuery,
        todayQuery,
        (branch
          ? supabase.from("patients").select("id, code, full_name, created_at").eq("registered_branch_id", branch.id)
          : supabase.from("patients").select("id, code, full_name, created_at")
        )
          .order("created_at", { ascending: false })
          .limit(5),
      ])
    : Promise.resolve([{ count: 0 }, { count: 0 }, { data: [] }] as const);

  // Today's appointments (India time) for the active branch, or every accessible branch.
  const canSeeAppts = can(ctx, "appointments", "view");
  const dayStart = istStartOfDayIso();
  const dayEnd = new Date(new Date(dayStart).getTime() + 86_400_000).toISOString();
  let apptQuery = supabase
    .from("appointments")
    .select("id, status, starts_at, guest_name, patients(full_name), staff:staff_profiles!appointments_staff_id_fkey(full_name)")
    .gte("starts_at", dayStart)
    .lt("starts_at", dayEnd)
    .not("status", "in", "(draft,cancelled)")
    .order("starts_at");
  if (branch) apptQuery = apptQuery.eq("branch_id", branch.id);
  const apptsBatch = canSeeAppts ? apptQuery : Promise.resolve({ data: [] as never[] });
  const setupBatch = ctx.isSuperAdmin
    ? Promise.all([
        supabase.from("branches").select("name, gstin"),
        supabase.from("services").select("id", { count: "exact", head: true }).eq("is_active", true),
        supabase.from("service_branch_prices").select("service_id", { count: "exact", head: true }),
        supabase.from("staff_profiles").select("full_name, user_id").eq("is_active", true),
        supabase.from("packages").select("id", { count: "exact", head: true }).eq("is_active", false),
      ])
    : null;
  const [[{ count: patientCount }, { count: todayCount }, { data: recent }], { data: apptRows }, setup] = await Promise.all([patientsBatch, apptsBatch, setupBatch]);
  const todayAppts = apptRows ?? [];

  // Setup checklist for super admins: what still needs the clinic's input.
  let checklist: { done: boolean; text: string; href?: string }[] = [];
  if (setup) {
    const [{ data: branches }, { count: services }, { count: priced }, { data: staff }, { count: inactivePackages }] = setup;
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
            <span className="flex flex-wrap gap-2">
              {can(ctx, "appointments", "create") && (
                <Link href="/appointments/walk-in" className={buttonClass()}>
                  <UserPlus className="size-4" aria-hidden /> Walk-in
                </Link>
              )}
              <Link href="/patients/new" className={buttonClass("secondary")}>
                Register patient
              </Link>
            </span>
          )
        }
      />
      {denied && (
        <div className="mb-6">
          <FormMessage>You don&apos;t have permission to open that page.</FormMessage>
        </div>
      )}

      {canSeePatients && (
        <div className="mb-6 grid grid-cols-3 gap-3 sm:gap-4">
          <Kpi label="Patients" value={patientCount ?? 0} tint="bg-blush/60" />
          <Kpi label="Registered today" value={todayCount ?? 0} tint="bg-primary-tint" />
          <Kpi label="Appointments today" value={todayAppts.length} tint="bg-status-completed-tint" />
        </div>
      )}

      <RolePanels ctx={ctx} />

      <div className="grid gap-6 lg:grid-cols-2">
        {canSeeAppts && (
          <Card className="lg:col-span-2">
            <CardHeader
              title="Today"
              eyebrow={`${todayAppts.length} appointment${todayAppts.length === 1 ? "" : "s"}`}
              actions={
                <Link href="/appointments" className={buttonClass("secondary", "sm")}>
                  Open calendar
                </Link>
              }
            />
            {todayAppts.length > 0 ? (
              <ul className="divide-y divide-border">
                {todayAppts.slice(0, 8).map((ap) => {
                  const st = APPOINTMENT_STATUSES[ap.status as AppointmentStatus];
                  return (
                    <li key={ap.id}>
                      <Link href={`/appointments/${ap.id}`} className="flex items-center gap-4 px-5 py-2.5 text-sm hover:bg-shell">
                        <span className="w-20 font-semibold tabular-nums">
                          {new Date(ap.starts_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}
                        </span>
                        <span className="flex-1 truncate">{(ap.patients as { full_name: string } | null)?.full_name ?? `${ap.guest_name} (enquiry)`}</span>
                        <span className="hidden truncate text-text-muted sm:block">{(ap.staff as { full_name: string } | null)?.full_name ?? ""}</span>
                        <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: st.tint === "transparent" ? "var(--color-surface-sunken)" : st.tint, color: st.color }}>
                          <span className="size-1.5 rounded-full" style={{ background: st.color }} />
                          {st.label}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="px-5 py-6 text-sm text-text-muted">No appointments today.</div>
            )}
          </Card>
        )}
        {canSeePatients && (
          <Card>
            <CardHeader
              title="Recently registered"
              actions={
                <Link href="/patients" className={buttonClass("secondary", "sm")}>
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
