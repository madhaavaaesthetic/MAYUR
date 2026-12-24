// Which consent forms a visit needs (pure, shared by the staff hand-off and tests).

/** Whether a required consent form applies to a visit (same rule as pendingConsents, without photo consent). */
export function consentApplies(doc: { kind: string; service_id: string | null }, visit: { type: string; serviceIds: string[] }): boolean {
  const forService = !!doc.service_id && visit.serviceIds.includes(doc.service_id);
  if (doc.kind === "general") return true;
  if (doc.kind === "procedure") return forService;
  if (doc.kind === "treatment") return visit.type === "procedure" || forService;
  return false;
}
