import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { buildCourses, type JourneyConsultation, type JourneyPackage, type JourneyTreatment, type JourneyUpcoming } from "@/lib/treatment-journey";

type Db = Awaited<ReturnType<typeof createClient>>;

/**
 * Treatment chart data for staff, read as the signed-in staff member (RLS decides what they see: a role
 * without clinical access simply gets no consultations). Includes staff-only detail: machine parameters,
 * observations and links to each record.
 */
export async function loadStaffJourney(supabase: Db, patientId: string, today: string) {
  const [{ data: tx }, { data: consults }, { data: pkgs }, { data: parts }, { data: booked }] = await Promise.all([
    supabase
      .from("treatment_records")
      .select(
        "id, created_at, performed_at, procedure_name, service_id, performer_name, performer_role, body_part_ids, products, parameters, observations, aftercare, follow_up_date, appointment_id, services(name), branches(name), package_instance_sessions(seq, instance_id, package_instances(name, total_sessions))",
      )
      .eq("patient_id", patientId)
      .order("created_at"),
    supabase
      .from("consultations")
      .select("id, created_at, appointment_id, diagnosis, advice, follow_up_date, branches(name), doctor:staff_profiles!consultations_doctor_id_fkey(full_name)")
      .eq("patient_id", patientId)
      .order("created_at"),
    supabase
      .from("package_instances")
      .select("id, name, status, total_sessions, start_date, valid_till, package_instance_sessions(seq, name, planned_date, status, completed_at)")
      .eq("patient_id", patientId)
      .neq("status", "cancelled"),
    supabase.from("body_parts").select("id, name"),
    supabase
      .from("appointments")
      .select("id, starts_at, type, status, branches(name), staff:staff_profiles!appointments_staff_id_fkey(full_name), appointment_services(services(name))")
      .eq("patient_id", patientId)
      .in("status", ["tentative", "scheduled", "confirmed", "checked_in", "engaged"])
      .gte("ends_at", new Date().toISOString())
      .order("starts_at")
      .limit(20),
  ]);

  const productIds = [...new Set((tx ?? []).flatMap((t) => ((t.products ?? []) as { product_id: string }[]).map((p) => p.product_id)))];
  const { data: prods } = productIds.length ? await supabase.from("products").select("id, name, unit").in("id", productIds) : { data: [] };
  const partName = new Map((parts ?? []).map((p) => [p.id, p.name]));
  const prodOf = new Map((prods ?? []).map((p) => [p.id, p]));

  const treatments: JourneyTreatment[] = (tx ?? []).map((t) => {
    const ps = t.package_instance_sessions as { seq: number; instance_id: string; package_instances: { name: string; total_sessions: number } | null } | null;
    return {
      id: t.id,
      at: t.performed_at ?? t.created_at,
      procedure: t.procedure_name,
      serviceId: t.service_id,
      service: (t.services as { name: string } | null)?.name ?? null,
      clinic: (t.branches as { name: string } | null)?.name ?? "",
      by: t.performer_name,
      byRole: t.performer_role,
      areas: ((t.body_part_ids ?? []) as string[]).map((id) => partName.get(id)).filter((n): n is string => !!n),
      products: ((t.products ?? []) as { product_id: string; qty: number }[]).flatMap((p) => {
        const pr = prodOf.get(p.product_id);
        return pr ? [{ name: pr.name, qty: Number(p.qty), unit: pr.unit }] : [];
      }),
      aftercare: t.aftercare,
      followUp: t.follow_up_date,
      packageInstanceId: ps?.instance_id ?? null,
      packageName: ps?.package_instances?.name ?? null,
      sessionSeq: ps?.seq ?? null,
      packageTotal: ps?.package_instances?.total_sessions ?? null,
      parameters: ((t.parameters ?? []) as { label: string; value: string }[]).filter((p) => p.label),
      observations: t.observations,
      href: t.appointment_id ? `/appointments/${t.appointment_id}` : undefined,
    };
  });

  const packages: JourneyPackage[] = (pkgs ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    status: p.status,
    total: p.total_sessions,
    startDate: p.start_date,
    validTill: p.valid_till,
    sessions: ((p.package_instance_sessions ?? []) as { seq: number; name: string; planned_date: string | null; status: string; completed_at: string | null }[])
      .map((s) => ({ seq: s.seq, name: s.name, plannedDate: s.planned_date, status: s.status, completedAt: s.completed_at }))
      .sort((a, b) => a.seq - b.seq),
  }));

  const consultations: JourneyConsultation[] = (consults ?? []).map((c) => ({
    id: c.id,
    at: c.created_at,
    doctor: (c.doctor as { full_name: string } | null)?.full_name ?? null,
    clinic: (c.branches as { name: string } | null)?.name ?? "",
    diagnosis: c.diagnosis ?? [],
    advice: c.advice,
    followUp: c.follow_up_date,
    href: c.appointment_id ? `/appointments/${c.appointment_id}/consult` : undefined,
  }));

  const upcoming: JourneyUpcoming[] = (booked ?? []).map((a) => ({
    id: a.id,
    at: a.starts_at,
    type: a.type,
    status: a.status,
    services: ((a.appointment_services ?? []) as { services: { name: string } | null }[]).map((s) => s.services?.name).filter((n): n is string => !!n),
    clinic: (a.branches as { name: string } | null)?.name ?? "",
    with: (a.staff as { full_name: string } | null)?.full_name ?? null,
    href: `/appointments/${a.id}`,
  }));

  return { courses: buildCourses(treatments, packages, today), consultations, upcoming };
}
