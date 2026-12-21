import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import { can, requirePermission } from "@/lib/auth/staff";
import { staffAtBranch } from "@/lib/branch-staff";
import { OTP_LENGTH } from "@/lib/integrations/otp-length";
import { createClient } from "@/lib/supabase/server";
import { zonedToUtcIso, zonedToday, addDays } from "@/lib/time";
import { WalkInForm } from "./walk-in-form";

export const metadata: Metadata = { title: "Walk-in" };

/** Fast desk registration for a patient who walks in: verify the mobile, a few health questions, straight to the doctor. */
export default async function WalkInPage({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const ctx = await requirePermission("appointments", "create");
  const sp = await searchParams;
  const branch = ctx.branches.find((b) => b.id === sp.branch) ?? ctx.activeBranch;
  const header = <PageHeader eyebrow="Front desk" title="Walk-in patient" back={<BackLink href="/appointments">Appointments</BackLink>} />;

  if (!can(ctx, "patients", "create")) {
    return (
      <div className="mx-auto max-w-2xl">
        {header}
        <Card>
          <EmptyState title="Reception registers walk-ins">You can see appointments, but registering a new patient needs the patients permission.</EmptyState>
        </Card>
      </div>
    );
  }
  if (!branch) {
    return (
      <div className="mx-auto max-w-2xl">
        {header}
        <Card className="p-6">
          <p className="mb-4 text-sm text-text-muted">Which clinic is the patient at?</p>
          <div className="flex flex-wrap gap-2">
            {ctx.branches.map((b) => (
              <Link key={b.id} href={`/appointments/walk-in?branch=${b.id}`} className={buttonClass("secondary")}>
                {b.name} ({b.code})
              </Link>
            ))}
          </div>
        </Card>
      </div>
    );
  }

  const supabase = await createClient();
  const { data: branchRow } = await supabase.from("branches").select("timezone").eq("id", branch.id).single();
  const tz = branchRow?.timezone ?? "Asia/Kolkata";
  const today = zonedToday(tz);
  const [people, { data: services }, { data: prices }, { data: queue }] = await Promise.all([
    staffAtBranch(branch.id),
    supabase.from("services").select("id, code, name, service_categories(name, sort)").eq("is_active", true).order("name"),
    supabase.from("service_branch_prices").select("service_id").eq("branch_id", branch.id).eq("is_available", true),
    // Patients already waiting with each doctor today, so reception can spread the load.
    supabase
      .from("appointments")
      .select("staff_id")
      .eq("branch_id", branch.id)
      .eq("status", "checked_in")
      .gte("starts_at", zonedToUtcIso(today, 0, tz))
      .lt("starts_at", zonedToUtcIso(addDays(today, 1), 0, tz)),
  ]);
  const waiting = new Map<string, number>();
  for (const q of queue ?? []) if (q.staff_id) waiting.set(q.staff_id, (waiting.get(q.staff_id) ?? 0) + 1);
  const doctors = people
    .filter((p) => p.role_key === "doctor")
    .map((p) => ({ id: p.id, name: p.full_name, waiting: waiting.get(p.id) ?? 0 }))
    .sort((a, b) => a.waiting - b.waiting || a.name.localeCompare(b.name));
  // Procedure-only walk-ins: whoever can do the procedure (technicians and therapists first).
  const ROLE_ORDER: Record<string, number> = { technician: 0, therapist: 1, doctor: 2 };
  const performers = people
    .filter((p) => p.role_key in ROLE_ORDER)
    .map((p) => ({ id: p.id, name: `${p.full_name} · ${p.role_key === "technician" ? "Technician" : p.role_key === "therapist" ? "Therapist" : "Doctor"}`, waiting: waiting.get(p.id) ?? 0, order: ROLE_ORDER[p.role_key]! }))
    .sort((a, b) => a.order - b.order || a.waiting - b.waiting || a.name.localeCompare(b.name))
    .map(({ order: _order, ...p }) => p);
  const priced = new Set((prices ?? []).map((p) => p.service_id));
  const visitOptions = (services ?? [])
    .filter((s) => priced.has(s.id))
    .map((s) => {
      const cat = s.service_categories as { name: string; sort: number } | null;
      return { id: s.id, name: s.name, code: s.code, category: cat?.name ?? "Other", sort: cat?.sort ?? 99 };
    })
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  const consult = visitOptions.find((s) => s.code === "CONSULT") ?? visitOptions[0] ?? null;

  return (
    <div className="mx-auto max-w-2xl">
      {header}
      <p className="-mt-3 mb-5 text-sm text-text-muted">
        {branch.name}: verify the mobile, ask four health questions and the patient goes straight to the doctor&apos;s queue.
      </p>
      <WalkInForm
        branch={{ id: branch.id, name: branch.name }}
        doctors={doctors}
        performers={performers}
        services={visitOptions.map(({ id, name, category }) => ({ id, name, category }))}
        defaultServiceId={consult?.id ?? null}
        otpLength={OTP_LENGTH}
        canBill={can(ctx, "billing", "create")}
      />
    </div>
  );
}
