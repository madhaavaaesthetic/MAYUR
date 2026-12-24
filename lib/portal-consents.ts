import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { consentApplies } from "@/lib/consent-rules";

export type PendingConsent = {
  id: string;
  kind: string;
  title: string;
  body: string;
  version: number;
  optional: boolean;
  appointment: { id: string; starts_at: string; branch_id: string; services: string[] } | null;
};

/**
 * Consent forms the patient should read and sign before upcoming visits. Same rule as the staff
 * journey: general forms always; for a procedure visit the treatment consent plus any form written for
 * one of the booked services; photo consent is offered as optional. Only the current published version
 * counts, so a re-issued form shows up again.
 */
export async function pendingConsents(patientId: string, businessId: string): Promise<PendingConsent[]> {
  const db = createAdminClient();
  const [{ data: docs }, { data: signed }, { data: appts }] = await Promise.all([
    db.from("consent_documents").select("id, kind, title, body, version, service_id").eq("business_id", businessId).eq("status", "published").order("kind"),
    db.from("consent_acceptances").select("consent_document_id").eq("patient_id", patientId),
    db
      .from("appointments")
      .select("id, starts_at, branch_id, type, appointment_services(service_id, services(name))")
      .eq("patient_id", patientId)
      .in("status", ["scheduled", "confirmed", "checked_in"])
      .gte("ends_at", new Date().toISOString())
      .order("starts_at")
      .limit(10),
  ]);
  const done = new Set((signed ?? []).map((s) => s.consent_document_id));
  const upcoming = (appts ?? []).map((a) => {
    const svc = (a.appointment_services ?? []) as { service_id: string; services: { name: string } | null }[];
    return { id: a.id, starts_at: a.starts_at, branch_id: a.branch_id, type: a.type, serviceIds: svc.map((s) => s.service_id), services: svc.map((s) => s.services?.name).filter(Boolean) as string[] };
  });
  const out: PendingConsent[] = [];
  for (const d of docs ?? []) {
    if (done.has(d.id)) continue;
    let appt: (typeof upcoming)[number] | undefined;
    let optional = false;
    if (d.kind === "general") appt = upcoming[0];
    else if (d.kind === "procedure") {
      appt = upcoming.find((a) => d.service_id && a.serviceIds.includes(d.service_id));
      if (!appt) continue;
    } else if (d.kind === "treatment") {
      appt = upcoming.find((a) => a.type === "procedure" || (d.service_id ? a.serviceIds.includes(d.service_id) : false));
      if (!appt) continue;
    } else if (d.kind === "photo") {
      appt = upcoming.find((a) => a.type === "procedure");
      if (!appt) continue;
      optional = true;
    }
    out.push({
      id: d.id,
      kind: d.kind,
      title: d.title,
      body: d.body,
      version: d.version ?? 1,
      optional,
      appointment: appt ? { id: appt.id, starts_at: appt.starts_at, branch_id: appt.branch_id, services: appt.services } : null,
    });
  }
  return out;
}

/**
 * Required consent forms the patient hasn't signed yet for one particular visit (by its type and services),
 * whatever else is booked. pendingConsents attaches each form to the first upcoming visit it fits, so a
 * patient with an earlier procedure booked would otherwise show nothing pending for the new one.
 * Photo consent is optional and not counted.
 */
export async function consentsDueFor(patientId: string, businessId: string, visit: { type: string; serviceIds: string[] }): Promise<string[]> {
  const db = createAdminClient();
  const [{ data: docs }, { data: signed }] = await Promise.all([
    db.from("consent_documents").select("id, kind, title, service_id").eq("business_id", businessId).eq("status", "published").order("kind"),
    db.from("consent_acceptances").select("consent_document_id").eq("patient_id", patientId),
  ]);
  const done = new Set((signed ?? []).map((s) => s.consent_document_id));
  return (docs ?? []).filter((d) => !done.has(d.id) && consentApplies(d, visit)).map((d) => d.title);
}
