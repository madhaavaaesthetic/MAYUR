import { z } from "zod";

/** One field of a consultation template (the form is data, so the clinic can add its own). */
export type FieldSpec = {
  key: string;
  label: string;
  type: "text" | "textarea" | "number" | "select" | "multiselect" | "checkbox";
  options?: string[];
  hint?: string;
};

export const rxItem = z.object({
  drug: z.string().trim().min(1, "Every medicine needs a name").max(120),
  strength: z.string().trim().max(60).optional().default(""),
  dose: z.string().trim().max(60).optional().default(""),
  frequency: z.string().trim().max(60).optional().default(""),
  duration: z.string().trim().max(60).optional().default(""),
  route: z.string().trim().max(40).optional().default(""),
  instructions: z.string().trim().max(200).optional().default(""),
});
export type RxItem = z.infer<typeof rxItem>;

export const EMPTY_RX: RxItem = { drug: "", strength: "", dose: "", frequency: "", duration: "", route: "", instructions: "" };

/** Common Indian prescription shorthand, offered as suggestions (free text is always allowed). */
export const FREQUENCIES = ["OD (once daily)", "BD (twice daily)", "TDS (three times)", "QID (four times)", "HS (at bedtime)", "SOS (as needed)", "Alternate days", "Once a week"];
export const ROUTES = ["Oral", "Topical", "Scalp application", "Intralesional", "Injection (IM)", "Injection (IV)", "Subcutaneous", "Intradermal", "Shampoo", "Face wash"];
/** Dose suggestions: tablets and capsules, injectables by vial or ml, and topical amounts. Free text is still allowed. */
export const DOSES = ["1 tablet", "½ tablet", "1 capsule", "1 vial", "½ vial", "1 ampoule", "0.5 ml", "1 ml", "2 ml", "5 ml", "10 ml", "1 sachet", "2 drops", "Thin layer", "Pea-sized amount"];
/** Pack / stock units for medicines and consumables (pharmacy product form). */
export const PRODUCT_UNITS = ["tablet", "capsule", "strip", "vial", "ampoule", "ml", "bottle", "tube", "sachet", "kit", "piece", "syringe", "box", "g"];

/** Keeps only values that belong to the template's fields, typed to the field kind. */
export function cleanConsultationData(schema: FieldSpec[], data: Record<string, unknown>) {
  const out: Record<string, string | number | boolean | string[]> = {};
  for (const f of schema) {
    const v = data[f.key];
    if (v == null || v === "") continue;
    if (f.type === "checkbox") out[f.key] = v === true || v === "true" || v === "on";
    else if (f.type === "number") {
      const n = Number(v);
      if (Number.isFinite(n)) out[f.key] = n;
    } else if (f.type === "multiselect") {
      const arr = (Array.isArray(v) ? v : [v]).map(String).filter((x) => !f.options || f.options.includes(x));
      if (arr.length) out[f.key] = arr;
    } else if (f.type === "select") {
      if (!f.options || f.options.includes(String(v))) out[f.key] = String(v).slice(0, 200);
    } else out[f.key] = String(v).slice(0, 4000);
  }
  return out;
}

/** "Label: value" lines for summaries and printouts. */
export function describeConsultation(schema: FieldSpec[], data: Record<string, unknown>) {
  return schema
    .filter((f) => data[f.key] != null && data[f.key] !== "" && data[f.key] !== false)
    .map((f) => {
      const v = data[f.key];
      return { label: f.label, value: f.type === "checkbox" ? "Yes" : Array.isArray(v) ? v.join(", ") : String(v) };
    });
}
