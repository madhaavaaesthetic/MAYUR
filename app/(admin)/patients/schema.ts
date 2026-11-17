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

export const patientSchema = z.object({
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
  gender: optional(z.enum(["female", "male", "other", "undisclosed"])),
  date_of_birth: optional(
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the date picker.")
      .refine((d) => d <= new Date().toISOString().slice(0, 10), "Date of birth can't be in the future."),
  ),
  profession: optional(z.string().trim().max(80)),
  source: optional(z.string().trim().max(40)),
  referred_by: optional(z.string().trim().max(120)),
  assigned_doctor_id: optional(z.string().uuid()),
  address_line: optional(z.string().trim().max(200)),
  city: optional(z.string().trim().max(80)),
  postal_code: optional(z.string().trim().regex(/^\d{6}$/, "PIN code is 6 digits.")),
  tags: optional(z.string().trim().max(200)),
  notes: optional(z.string().trim().max(2000)),
});

export const createPatientSchema = patientSchema.extend({
  registered_branch_id: z.string().uuid("Choose the branch."),
});

export type PatientFormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
  existing?: { id: string; code: string; name: string };
};

export function toRow(data: z.infer<typeof patientSchema>) {
  return {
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
