import { isFailure, redirectTarget } from "@/lib/once-shared";
import { CONSENT_VISIT_STATUSES, consentApplies, consentVisitCutoff } from "@/lib/consent-rules";

let pass = 0, fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log("FAIL", label, "\n  got ", JSON.stringify(got), "\n  want", JSON.stringify(want));
};

// A failed save is forgotten (can be tried again); anything that created something is remembered.
eq("error only is a failure", isFailure({ error: "Slot taken" }), true);
eq("error with empty extras is a failure", isFailure({ error: "x", id: undefined, receipt: null }), true);
eq("success is not a failure", isFailure({ receipt: "TNA/R/26-27/0007" }), false);
eq("booked but task failed is remembered", isFailure({ appointmentId: "a1", consents: [], error: "Booked, but the task didn't go through" }), false);
eq("empty object is not a failure", isFailure({}), false);
eq("undefined is not a failure", isFailure(undefined), false);

// Redirect digests: vinext encodes the URL, Next writes it plain.
eq("vinext redirect", redirectTarget({ digest: `NEXT_REDIRECT;;${encodeURIComponent("/billing/abc?pay=1")}` }), "/billing/abc?pay=1");
eq("next redirect", redirectTarget({ digest: "NEXT_REDIRECT;replace;/appointments/x?booked=1;307;" }), "/appointments/x?booked=1");
eq("not a redirect", redirectTarget(new Error("boom")), null);
eq("not-found isn't a redirect", redirectTarget({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" }), null);

// Consent forms for one visit, whatever else is booked (C1).
const proc = { type: "procedure", serviceIds: ["svc-laser"] };
eq("general always", consentApplies({ kind: "general", service_id: null }, proc), true);
eq("treatment consent for any procedure", consentApplies({ kind: "treatment", service_id: null }, proc), true);
eq("treatment consent not for a consultation", consentApplies({ kind: "treatment", service_id: null }, { type: "consultation", serviceIds: [] }), false);
eq("procedure form for its own service", consentApplies({ kind: "procedure", service_id: "svc-laser" }, proc), true);
eq("procedure form not for another service", consentApplies({ kind: "procedure", service_id: "svc-peel" }, proc), false);
eq("photo consent is optional", consentApplies({ kind: "photo", service_id: null }, proc), false);
eq("procedure form not for a consultation booked against that treatment", consentApplies({ kind: "procedure", service_id: "svc-laser" }, { type: "consultation", serviceIds: ["svc-laser"] }), false);
eq("treatment consent not for a consultation booked against a treatment", consentApplies({ kind: "treatment", service_id: null }, { type: "consultation", serviceIds: ["svc-laser"] }), false);
eq("general form still for a consultation", consentApplies({ kind: "general", service_id: null }, { type: "consultation", serviceIds: [] }), true);

eq("an in-progress visit still collects consent", (CONSENT_VISIT_STATUSES as readonly string[]).includes("engaged"), true);
eq("consent window reaches 12h back", consentVisitCutoff(Date.UTC(2026, 11, 26, 12)), "2026-12-26T00:00:00.000Z");
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
