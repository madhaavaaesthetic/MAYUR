import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/card";
import { SlotPicker } from "@/components/portal/widgets";
import { fmtWhen, hoursUntil, portalSettings, requirePatient } from "@/lib/portal";
import { portalDays } from "@/lib/portal-booking";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Reschedule" };

export default async function ReschedulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await requirePatient();
  // RLS: patients read only their own appointments.
  const { data: a } = await me.supabase.from("appointments").select("id, branch_id, staff_id, starts_at, ends_at, status, appointment_services(service_id)").eq("id", id).maybeSingle();
  if (!a) notFound();
  const settings = await portalSettings(me.patient.business_id);
  const movable = ["scheduled", "confirmed"].includes(a.status) && hoursUntil(a.starts_at) >= settings.rescheduleMinHours;
  // Patients can't read the services table; look the codes up server-side (the visit itself was checked above).
  const serviceIds = ((a.appointment_services ?? []) as { service_id: string }[]).map((s) => s.service_id);
  const { data: svc } = serviceIds.length ? await createAdminClient().from("services").select("code").in("id", serviceIds) : { data: [] };
  const consult = (svc ?? []).some((s) => s.code === "CONSULT");
  const days = movable
    ? await portalDays({ branchId: a.branch_id, durationMinutes: Math.round((new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60000), staffId: a.staff_id, excludeAppointmentId: a.id, consult })
    : [];
  const w = fmtWhen(a.starts_at);
  return (
    <>
      <Link href="/p/visits" className="text-sm font-semibold text-peacock hover:underline">
        ← My visits
      </Link>
      <Card className="p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Now booked for</p>
        <p className="mt-1 text-lg font-semibold">
          {w.day} · {w.time}
        </p>
      </Card>
      <Card className="p-5">
        {movable ? (
          <>
            <h1 className="mb-3 text-base font-semibold">Pick a new time</h1>
            <SlotPicker days={days} mode="reschedule" appointmentId={a.id} />
          </>
        ) : (
          <p className="text-sm">This visit can no longer be moved online. Please call the clinic.</p>
        )}
      </Card>
    </>
  );
}
