import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/utils";

export const PATIENT_SOURCES = ["Walk-in", "Phone call", "WhatsApp", "Website", "Instagram", "Google", "Justdial", "Referral", "Other"] as const;
export const GENDERS = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
  { value: "undisclosed", label: "Prefer not to say" },
] as const;

/** Empty form inputs arrive as "" — treat them as "not provided". */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());

const baseSchema = z.object({
  full_name: z.string().trim().min(2, "Enter the patient's full name.").max(120),
  phone: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const phone = normalizeIndianPhone(v);
      if (!phone) ctx.addIssue({ code: "custom", message: "Enter a valid 10-digit Indian mobile number." });
      return phone ?? "";
    }),
  email: optional(z.string().trim().toLowerCase().email("Enter a valid email address.")),
  // Receptionist SOP 3.4: personal details are mandatory at registration.
  gender: z.enum(["female", "male", "other", "undisclosed"], { message: "Choose the gender." }),
  date_of_birth: z
    .string({ message: "Enter the date of birth." })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter the date of birth.")
    .refine((d) => d <= new Date().toISOString().slice(0, 10), "Date of birth can't be in the future."),
  profession: optional(z.string().trim().max(80)),
  source: z.string({ message: "Choose how they heard about us." }).trim().min(1, "Choose how they heard about us.").max(40),
  // Medical history declaration (Receptionist SOP 3.4): each list is filled in or ticked "None".
  mh_conditions: optional(z.string().trim().max(1000)),
  mh_conditions_none: optional(z.literal("on")),
  mh_allergies: optional(z.string().trim().max(1000)),
  mh_allergies_none: optional(z.literal("on")),
  mh_medications: optional(z.string().trim().max(1000)),
  mh_medications_none: optional(z.literal("on")),
  mh_pregnancy: optional(z.enum(["no", "pregnant", "breastfeeding"])),
  mh_notes: optional(z.string().trim().max(1000)),
  referred_by: optional(z.string().trim().max(120)),
  assigned_doctor_id: optional(z.string().uuid()),
  address_line: optional(z.string().trim().max(200)),
  city: optional(z.string().trim().max(80)),
  postal_code: optional(z.string().trim().regex(/^\d{6}$/, "PIN code is 6 digits.")),
  tags: optional(z.string().trim().max(200)),
  notes: optional(z.string().trim().max(2000)),
});

const MH_LISTS = [
  ["mh_conditions", "known medical conditions"],
  ["mh_allergies", "allergies"],
  ["mh_medications", "current medications"],
] as const;

function medicalHistoryRules<T extends z.infer<typeof baseSchema>>(v: T, ctx: z.RefinementCtx) {
  for (const [key, label] of MH_LISTS) {
    const none = v[`${key}_none` as const] === "on";
    if (!v[key] && !none) ctx.addIssue({ code: "custom", path: [key], message: `List the ${label} or tick "None".` });
    if (v[key] && none) ctx.addIssue({ code: "custom", path: [key], message: `You ticked "None" but also listed ${label}. Keep one.` });
  }
  if (v.gender === "female" && !v.mh_pregnancy) ctx.addIssue({ code: "custom", path: ["mh_pregnancy"], message: "Ask about pregnancy / breast-feeding." });
}

/** Medical-history problems from the raw form values, so they show together with the other field errors. */
export function medicalHistoryErrors(values: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [key, label] of MH_LISTS) {
    const none = values[`${key}_none`] === "on";
    const text = (values[key] ?? "").trim();
    if (!text && !none) out[key] = `List the ${label} or tick "None".`;
    if (text && none) out[key] = `You ticked "None" but also listed ${label}. Keep one.`;
  }
  if (values.gender === "female" && !values.mh_pregnancy) out.mh_pregnancy = "Ask about pregnancy / breast-feeding.";
  return out;
}

export const patientSchema = baseSchema.superRefine(medicalHistoryRules);
export const createPatientSchema = baseSchema
  .extend({ registered_branch_id: z.string().uuid("Choose the branch.") })
  .superRefine(medicalHistoryRules);

/**
 * Legacy CSV import: old records rarely carry gender, birth date or history. They come in without a
 * medical-history declaration, and the check-in gate makes reception complete it before the first visit.
 */
export const importPatientSchema = baseSchema.extend({
  gender: optional(z.enum(["female", "male", "other", "undisclosed"])),
  date_of_birth: optional(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)),
  source: optional(z.string().trim().max(40)),
});

export type PatientFormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
  existing?: { id: string; code: string; name: string };
};

export function toRow(data: z.infer<typeof importPatientSchema>, declared = true) {
  return {
    medical_history: !declared ? null : {
      conditions: data.mh_conditions ?? null,
      allergies: data.mh_allergies ?? null,
      medications: data.mh_medications ?? null,
      pregnancy: data.mh_pregnancy ?? null,
      notes: data.mh_notes ?? null,
    },
    full_name: data.full_name,
    phone: data.phone,
    email: data.email ?? null,
    gender: data.gender ?? null,
    date_of_birth: data.date_of_birth ?? null,
    profession: data.profession ?? null,
    source: data.source ?? null,
    referred_by: data.referred_by ?? null,
    assigned_doctor_id: data.assigned_doctor_id ?? null,
    address: { line1: data.address_line ?? null, city: data.city ?? null, postal_code: data.postal_code ?? null },
    tags: (data.tags ?? "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean),
    notes: data.notes ?? null,
  };
}

export function fieldErrors(error: z.ZodError) {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
