// Which consent forms a visit needs (pure, shared by the staff hand-off and tests).

/**
 * Visits that still need their consent forms: booked, arrived or in progress, and not long past their
 * end time. Shared by the patient portal and the staff Consents tab so both list the same forms
 * (a patient in the chair can still sign on their phone).
 */
export const CONSENT_VISIT_STATUSES = ["scheduled", "confirmed", "checked_in", "engaged"] as const;
export const CONSENT_VISIT_GRACE_HOURS = 12;
export function consentVisitCutoff(now = Date.now()): string {
  return new Date(now - CONSENT_VISIT_GRACE_HOURS * 3600_000).toISOString();
}

/**
 * Whether a required consent form applies to a visit (used by the portal, the patient's Consents tab and the
 * procedure hand-off; photo consent is optional and handled separately). Treatment and procedure forms are
 * only for procedure visits: a consultation booked against a treatment asks nothing, because whether the
 * procedure happens is decided at the consultation, and the procedure booking then brings its forms.
 */
export function consentApplies(doc: { kind: string; service_id: string | null }, visit: { type: string; serviceIds: string[] }): boolean {
  if (doc.kind === "general") return true;
  if (visit.type !== "procedure") return false;
  if (doc.kind === "treatment") return true;
  if (doc.kind === "procedure") return !!doc.service_id && visit.serviceIds.includes(doc.service_id);
  return false;
}
