import { z } from "zod";

/**
 * Patient-facing versions of the registration and medical-history rules (Receptionist SOP 3.4):
 * the same fields reception collects, worded for the patient filling them on their own phone.
 */

const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());

export const healthSchema = z.object({
  gender: z.enum(["female", "male", "other", "undisclosed"], { message: "Choose your gender." }),
  mh_conditions: optional(z.string().trim().max(1000)),
  mh_conditions_none: optional(z.literal("on")),
  mh_allergies: optional(z.string().trim().max(1000)),
  mh_allergies_none: optional(z.literal("on")),
  mh_medications: optional(z.string().trim().max(1000)),
  mh_medications_none: optional(z.literal("on")),
  mh_pregnancy: optional(z.enum(["no", "pregnant", "breastfeeding"])),
  mh_notes: optional(z.string().trim().max(1000)),
});

export const signupSchema = healthSchema.extend({
  full_name: z.string().trim().min(2, "Enter your full name.").max(120),
  email: optional(z.string().trim().toLowerCase().email("Enter a valid email address.")),
  date_of_birth: z
    .string({ message: "Enter your date of birth." })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter your date of birth.")
    .refine((d) => d <= new Date().toISOString().slice(0, 10), "Date of birth can't be in the future.")
    .refine((d) => d >= "1900-01-01", "Check the year of birth."),
  registered_branch_id: z.string().uuid("Choose your clinic."),
  source: optional(z.string().trim().max(40)),
  address_line: optional(z.string().trim().max(200)),
  city: optional(z.string().trim().max(80)),
  postal_code: optional(z.string().trim().regex(/^\d{6}$/, "PIN code is 6 digits.")),
  privacy: z.literal("on", { message: "Please accept the privacy notice to continue." }),
});

const LISTS = [
  ["mh_conditions", "any medical conditions"],
  ["mh_allergies", "any allergies"],
  ["mh_medications", "medicines you take"],
] as const;

/** Each list is either filled in or ticked "None"; women are asked about pregnancy. */
export function healthErrors(values: Record<string, string>) {
  const out: Record<string, string> = {};
  for (const [key, label] of LISTS) {
    const none = values[`${key}_none`] === "on";
    const text = (values[key] ?? "").trim();
    if (!text && !none) out[key] = `Write ${label}, or tick "None".`;
    if (text && none) out[key] = `You ticked "None" but also wrote something. Keep one.`;
  }
  if (values.gender === "female" && !values.mh_pregnancy) out.mh_pregnancy = "Tell us if you are pregnant or breast-feeding.";
  return out;
}

export function zodErrors(error: z.ZodError) {
  const out: Record<string, string> = {};
  for (const issue of error.issues) out[String(issue.path[0] ?? "form")] ??= issue.message;
  return out;
}

export function healthRow(v: z.infer<typeof healthSchema>) {
  return {
    conditions: v.mh_conditions ?? null,
    allergies: v.mh_allergies ?? null,
    medications: v.mh_medications ?? null,
    pregnancy: v.gender === "female" ? (v.mh_pregnancy ?? null) : null,
    notes: v.mh_notes ?? null,
  };
}

/** Field-ordered list used by the wizard to jump back to the first step with an error. */
export const SIGNUP_STEP_OF: Record<string, "about" | "health" | "finish"> = {
  full_name: "about",
  gender: "about",
  date_of_birth: "about",
  email: "about",
  registered_branch_id: "about",
  address_line: "about",
  city: "about",
  postal_code: "about",
  source: "about",
  mh_conditions: "health",
  mh_allergies: "health",
  mh_medications: "health",
  mh_pregnancy: "health",
  mh_notes: "health",
  privacy: "finish",
};
