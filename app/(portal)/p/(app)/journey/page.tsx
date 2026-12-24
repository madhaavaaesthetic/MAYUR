import type { Metadata } from "next";
import { TreatmentChart } from "@/components/clinical/treatment-chart";
import { PrintButton } from "@/components/ui/print-button";
import { requirePatient } from "@/lib/portal";
import { zonedToday } from "@/lib/time";
import { buildCourses, type JourneyConsultation, type JourneyPackage, type JourneyTreatment, type JourneyUpcoming } from "@/lib/treatment-journey";

export const metadata: Metadata = { title: "My treatment chart" };

type Row = {
  treatments: {
    id: string; at: string; procedure: string; service_id: string | null; service: string | null; clinic: string; by: string | null; by_role: string | null;
    areas: string[]; products: { name: string; qty: number; unit: string }[]; aftercare: string | null; follow_up: string | null;
    package_instance_id: string | null; package_name: string | null; session_seq: number | null; package_total: number | null;
  }[];
  consultations: { id: string; at: string; doctor: string | null; clinic: string; diagnosis: string[]; advice: string | null; follow_up: string | null }[];
  upcoming?: { id: string; at: string; type: string; status: string; services: string[]; clinic: string; with: string | null }[];
  packages: { id: string; name: string; status: string; total: number; start_date: string | null; valid_till: string | null; sessions: { seq: number; name: string; planned_date: string | null; status: string; completed_at: string | null }[] }[];
};

/** The patient's own treatment chart: each course visit by visit (patient-facing fields only, via portal_treatment_journey). */
export default async function JourneyPage() {
  const me = await requirePatient();
  const { data } = await me.supabase.rpc("portal_treatment_journey");
  const row = (data ?? { treatments: [], consultations: [], packages: [] }) as unknown as Row;
  const today = zonedToday("Asia/Kolkata");

  const treatments: JourneyTreatment[] = row.treatments.map((t) => ({
    id: t.id, at: t.at, procedure: t.procedure, serviceId: t.service_id, service: t.service, clinic: t.clinic, by: t.by, byRole: t.by_role,
    areas: t.areas, products: t.products, aftercare: t.aftercare, followUp: t.follow_up,
    packageInstanceId: t.package_instance_id, packageName: t.package_name, sessionSeq: t.session_seq, packageTotal: t.package_total,
  }));
  const packages: JourneyPackage[] = row.packages.map((p) => ({
    id: p.id, name: p.name, status: p.status, total: p.total, startDate: p.start_date, validTill: p.valid_till,
    sessions: p.sessions.map((s) => ({ seq: s.seq, name: s.name, plannedDate: s.planned_date, status: s.status, completedAt: s.completed_at })),
  }));
  const upcoming: JourneyUpcoming[] = (row.upcoming ?? []).map((u) => ({ id: u.id, at: u.at, type: u.type, status: u.status, services: u.services ?? [], clinic: u.clinic, with: u.with }));
  const consultations: JourneyConsultation[] = row.consultations.map((c) => ({
    id: c.id, at: c.at, doctor: c.doctor, clinic: c.clinic, diagnosis: c.diagnosis ?? [], advice: c.advice, followUp: c.follow_up,
  }));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl text-text">My treatment chart</h1>
          <p className="text-sm text-text-muted">Every visit of your treatment, what was done and what&apos;s next.</p>
        </div>
        <PrintButton label="Print / save as PDF" />
      </div>
      <TreatmentChart courses={buildCourses(treatments, packages, today)} consultations={consultations} upcoming={upcoming} audience="patient" today={today} />
    </>
  );
}
