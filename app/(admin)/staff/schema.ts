import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/utils";

/** Roles only a super admin may assign (mirrors the staff_profiles RLS policies). */
export const PRIVILEGED_ROLES = ["super_admin", "branch_manager", "accountant"] as const;

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const staffSchema = z.object({
  full_name: z.string().trim().min(2, "Enter the full name.").max(120),
  role_key: z.string().min(1, "Choose a role."),
  home_branch_id: z.string().uuid("Choose the home branch."),
  extra_branch_ids: z.array(z.string().uuid()).default([]),
  phone: z.preprocess(
    blankToUndefined,
    z
      .string()
      .transform((v, ctx) => {
        const p = normalizeIndianPhone(v);
        if (!p) ctx.addIssue({ code: "custom", message: "Enter a valid 10-digit Indian mobile number." });
        return p ?? "";
      })
      .optional(),
  ),
  email: z.preprocess(blankToUndefined, z.string().trim().toLowerCase().email("Enter a valid email address.").optional()),
  specialization: z.preprocess(blankToUndefined, z.string().trim().max(160).optional()),
  registration_no: z.preprocess(blankToUndefined, z.string().trim().max(60).optional()),
});

export type StaffFormState = { error?: string; fieldErrors?: Record<string, string>; values?: Record<string, string | string[]> };
/** created: shown once on screen. emailed: whether the same details also reached their inbox. */
export type LoginState = { error?: string; created?: { email: string; password: string; emailed: boolean; emailError?: string } };

export function readStaffForm(formData: FormData) {
  return {
    ...Object.fromEntries([...formData.entries()].filter(([k]) => k !== "extra_branch_ids").map(([k, v]) => [k, String(v)])),
    extra_branch_ids: formData.getAll("extra_branch_ids").map(String),
  };
}
