/** SOP manual v1.0 (Nov 2026) vocabulary used by the gates in migration 042 (PRD §6.17). */

/** Doctor SOP 4.1 — General consultation steps the doctor confirms (the rest are fields on the form). */
export const CONSULT_SOP_STEPS = [
  { key: "identity_verified", label: "Patient identity verified", treatmentOnly: false },
  { key: "history_reviewed", label: "Medical history, allergies and current medications reviewed", treatmentOnly: false },
  { key: "assessment_done", label: "Relevant assessment done (skin / hair & scalp)", treatmentOnly: false },
  { key: "options_explained", label: "Treatment options explained", treatmentOnly: true },
  { key: "risks_explained", label: "Risks, benefits and limitations discussed", treatmentOnly: true },
  { key: "contraindications_checked", label: "Suitability and contraindications checked", treatmentOnly: true },
] as const;
export type ConsultSopKey = (typeof CONSULT_SOP_STEPS)[number]["key"];

/**
 * What the consultation ended in (stored as sop.outcome). A patient who only wants advice or medicines is
 * not taken through the treatment steps; anything else (including older consultations with no outcome)
 * keeps the full Doctor SOP 4.1 checklist. Mirrored by app.consultation_sop_gate in the database.
 */
export const CONSULT_OUTCOMES = {
  consult_only: { label: "Consultation only", hint: "Advice or medicines; no procedure for now." },
  treatment: { label: "Treatment recommended", hint: "A procedure or course of treatment is advised." },
} as const;
export type ConsultOutcome = keyof typeof CONSULT_OUTCOMES;
export const consultOutcomeOf = (sop: Record<string, unknown> | null | undefined): ConsultOutcome => (sop?.outcome === "consult_only" ? "consult_only" : "treatment");
/** Checklist steps that apply to a consultation with this outcome. */
export const consultStepsFor = (outcome: ConsultOutcome) => CONSULT_SOP_STEPS.filter((s) => outcome === "treatment" || !s.treatmentOnly);

/** Treatment preparation (SOP 4.2/4.3) and infection-control workflow (SOP 5.2). */
export const TREATMENT_SAFETY_STEPS = [
  { key: "room_prepared", label: "Treatment room prepared and clean" },
  { key: "equipment_ready", label: "Equipment checked and ready" },
  { key: "consumables_ready", label: "Consumables ready (sterile, in date)" },
  { key: "hand_hygiene", label: "Hand hygiene done" },
  { key: "ppe", label: "PPE worn" },
  { key: "waste_disposed", label: "Waste disposed in the right colour-coded bin" },
  { key: "area_disinfected", label: "Area cleaned and disinfected after the patient" },
] as const;
export type TreatmentSafetyKey = (typeof TREATMENT_SAFETY_STEPS)[number]["key"];

/** Digital payment methods that need a transaction reference (Accountant SOP 7.2). */
export const REF_REQUIRED_METHODS = ["upi", "card", "bank"] as const;

export type MedicalHistory = {
  conditions: string | null;
  allergies: string | null;
  medications: string | null;
  pregnancy: "no" | "pregnant" | "breastfeeding" | null;
  notes: string | null;
};

/** Database gate messages (raised with SQLSTATE 23514/42501) are written for staff; show them as they are. */
export function sopError(error: { message: string; code?: string } | null, fallback: string) {
  if (!error) return fallback;
  if (/violates (check|row-level)/.test(error.message)) return fallback;
  if (["23514", "42501", "P0001"].includes(error.code ?? "")) return error.message;
  return fallback;
}
