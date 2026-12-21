import type { Metadata } from "next";
import { staffAtBranch } from "@/lib/branch-staff";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/button";
import { Card, PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { branchProviders, getBookingSettings } from "@/lib/scheduling";
import { createClient } from "@/lib/supabase/server";
import { zonedToday } from "@/lib/time";
import { BookingWizard } from "./booking-wizard";

export const metadata: Metadata = { title: "Book appointment" };

export default async function NewAppointmentPage({ searchParams }: { searchParams: Promise<{ branch?: string; patient?: string; session?: string; services?: string; mode?: string }> }) {
  const ctx = await requirePermission("appointments", "create");
  const sp = await searchParams;
  const branch = ctx.branches.find((b) => b.id === sp.branch) ?? ctx.activeBranch;
  // Procedure-only booking (no consultation first): procedure services, done by a technician, therapist or doctor.
  const procedureOnly = sp.mode === "procedure";
  const keep = (extra: string) => `${extra}${procedureOnly ? "&mode=procedure" : ""}`;

  if (!branch) {
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader eyebrow="Appointments" title="Book an appointment" />
        <Card className="p-6">
          <p className="mb-4 text-sm text-text-muted">Which branch is this booking for?</p>
          <div className="flex flex-wrap gap-2">
            {ctx.branches.map((b) => (
              <Link key={b.id} href={keep(`/appointments/new?branch=${b.id}${sp.patient ? `&patient=${sp.patient}` : ""}${sp.session ? `&session=${sp.session}` : ""}${sp.services ? `&services=${sp.services}` : ""}`)} className={buttonClass("secondary")}>
                {b.name} ({b.code})
              </Link>
            ))}
          </div>
        </Card>
      </div>
    );
  }

  const supabase = await createClient();
  const [{ data: services }, { data: rooms }, { data: branchRow }, doctorsAndTherapists, settings, { data: patient }, people] = await Promise.all([
    supabase.from("services").select("id, code, name, duration_minutes, requires_staff_role, preparation, service_categories(name, sort)").eq("is_active", true).order("name"),
    supabase.from("rooms").select("id, name, space_type").eq("branch_id", branch.id).eq("is_active", true).order("name"),
    supabase.from("branches").select("timezone").eq("id", branch.id).single(),
    branchProviders(branch.id),
    getBookingSettings(),
    sp.patient ? supabase.from("patients").select("id, code, full_name, phone").eq("id", sp.patient).maybeSingle() : Promise.resolve({ data: null }),
    procedureOnly ? staffAtBranch(branch.id) : Promise.resolve([]),
  ]);
  const providers = procedureOnly
    ? people
        .filter((p) => p.role_key === "technician" || p.role_key === "therapist" || p.role_key === "doctor")
        .map((p) => ({ id: p.id, name: p.full_name, roleKey: p.role_key, specialization: null }))
    : doctorsAndTherapists;

  // "Book" from a package session: show which session this booking fulfils.
  const pkgSession = sp.session
    ? await supabase
        .from("package_instance_sessions")
        .select("id, seq, name, status, package_instances(name, patient_id)")
        .eq("id", sp.session)
        .maybeSingle()
        .then(({ data }) => {
          const inst = data?.package_instances as { name: string; patient_id: string } | null;
          return data && inst && inst.patient_id === sp.patient && (data.status === "pending" || data.status === "missed")
            ? { id: data.id, label: `${inst.name} · session ${data.seq} (${data.name})` }
            : null;
        })
    : null;

  const serviceList = (services ?? [])
    .filter((s) => !procedureOnly || ((s.service_categories as { name: string } | null)?.name !== "Consultation" && s.code !== "CONSULT"))
    .map((s) => {
      const cat = s.service_categories as { name: string; sort: number } | null;
      return { id: s.id, code: s.code, name: s.name, category: cat?.name ?? "Other", sort: cat?.sort ?? 99, duration: s.duration_minutes, requiresRole: s.requires_staff_role, preparation: s.preparation };
    })
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader eyebrow={`Appointments · ${branch.name}`} title={pkgSession ? "Book package session" : procedureOnly ? "Book a procedure" : "Book an appointment"} />
      {procedureOnly && !pkgSession && (
        <p className="-mt-3 mb-5 rounded-[var(--radius-control)] bg-primary-tint px-4 py-2.5 text-sm text-peacock-deep">
          Procedure only, no consultation first. The person doing it gets a task with the usual products, and any consent form for the treatment goes to the patient&apos;s portal to sign before the session.
        </p>
      )}
      {pkgSession && <p className="-mt-3 mb-5 rounded-[var(--radius-control)] bg-primary-tint px-4 py-2.5 text-sm text-peacock-deep">Booking {pkgSession.label}. It will be linked to the package.</p>}
      <BookingWizard
        branch={branch}
        today={zonedToday(branchRow?.timezone ?? "Asia/Kolkata")}
        services={serviceList}
        providers={providers}
        rooms={(rooms ?? []).map((r) => ({ id: r.id, name: r.name, spaceType: r.space_type }))}
        canManual={can(ctx, "appointments", "manual_slot")}
        canRegister={can(ctx, "patients", "create")}
        freeConsultationWeekday={settings.freeConsultationWeekday}
        initialPatient={patient ? { id: patient.id, code: patient.code, name: patient.full_name, phone: patient.phone } : null}
        initialServiceIds={(sp.services ?? "").split(",").filter((x) => serviceList.some((s) => s.id === x))}
        packageSession={pkgSession}
        canBill={can(ctx, "billing", "create")}
        mode={procedureOnly ? "procedure" : "any"}
      />
    </div>
  );
}
