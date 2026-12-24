import { cleanConsultationData, describeConsultation, rxItem, type FieldSpec } from "@/lib/clinical";
import { consultOutcomeOf, consultStepsFor } from "@/config/sop";

let pass = 0, fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log("FAIL", label, "\n  got ", JSON.stringify(got), "\n  want", JSON.stringify(want));
};

const schema: FieldSpec[] = [
  { key: "pattern", label: "Pattern", type: "select", options: ["A", "B"] },
  { key: "grafts", label: "Grafts", type: "number" },
  { key: "family", label: "Family history", type: "checkbox" },
  { key: "tests", label: "Tests", type: "multiselect", options: ["CBC", "Vit D"] },
  { key: "notes", label: "Notes", type: "textarea" },
];
eq("keeps valid values, drops unknown keys and options", cleanConsultationData(schema, { pattern: "B", grafts: "2500", family: true, tests: ["CBC", "Hack"], notes: "ok", evil: "x" }),
  { pattern: "B", grafts: 2500, family: true, tests: ["CBC"], notes: "ok" });
eq("invalid select option dropped", cleanConsultationData(schema, { pattern: "Z" }), {});
eq("non-numeric number dropped", cleanConsultationData(schema, { grafts: "lots" }), {});
eq("empty strings skipped", cleanConsultationData(schema, { notes: "" }), {});
eq("checkbox false kept as false", cleanConsultationData(schema, { family: false }), { family: false });
eq("long text capped", (cleanConsultationData(schema, { notes: "x".repeat(5000) }).notes as string).length, 4000);
eq("describe skips false/empty", describeConsultation(schema, { pattern: "A", family: false, tests: ["CBC", "Vit D"] }), [
  { label: "Pattern", value: "A" },
  { label: "Tests", value: "CBC, Vit D" },
]);
eq("rx item needs a drug", rxItem.safeParse({ drug: "  " }).success, false);
eq("rx item defaults", rxItem.parse({ drug: "Minoxidil" }), { drug: "Minoxidil", strength: "", dose: "", frequency: "", duration: "", route: "", instructions: "" });
// Consultation outcome: consult-only skips the treatment steps; anything else keeps all six.
eq("no outcome = treatment (older consultations)", consultOutcomeOf({ next_step: "x" }), "treatment");
eq("consult-only outcome read", consultOutcomeOf({ outcome: "consult_only" }), "consult_only");
eq("unknown outcome falls back to treatment", consultOutcomeOf({ outcome: "whatever" }), "treatment");
eq("consult-only steps", consultStepsFor("consult_only").map((s) => s.key), ["identity_verified", "history_reviewed", "assessment_done"]);
eq("treatment steps", consultStepsFor("treatment").length, 6);
console.log(`${pass} passed, ${fail} failed`);
