import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/utils";

/** Roles only a super admin may assign, for people other than a Center Head (mirrors app.assignable_role). */
export const PRIVILEGED_ROLES = ["super_admin", "branch_manager", "accountant"] as const;

/**
 * Whether this person may create, edit, remove or reinstate someone with `role` (mirrors app.assignable_role):
 * super admin → anyone; Center Head → every role below her (not Center Head, not super admin);
 * Admin / HR → not Center Head, Accountant or super admin.
 */
export function canManageRole(viewer: { isSuperAdmin: boolean; staff: { roleKey: string } }, role: string) {
  if (viewer.isSuperAdmin) return true;
  if (viewer.staff.roleKey === "branch_manager") return role !== "super_admin" && role !== "branch_manager";
  return !(PRIVILEGED_ROLES as readonly string[]).includes(role);
}

/** Ways a staff member stops working (offboarding) — plus reinstating a suspension. */
export const EXIT_KINDS = {
  resigned: { label: "Resigned", verb: "Resignation accepted" },
  left: { label: "Left / relieved", verb: "Relieved" },
  suspended: { label: "Suspended", verb: "Suspended" },
  terminated: { label: "Terminated (fired)", verb: "Terminated" },
} as const;
export type ExitKindKey = keyof typeof EXIT_KINDS;

export const exitSchema = z.object({
  kind: z.enum(["resigned", "left", "suspended", "terminated"]),
  effectiveOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the effective date."),
  reason: z.string().trim().min(3, "Give the reason in a few words.").max(500),
  remarks: z.string().trim().min(10, "Write your remarks for the letter (at least a sentence).").max(4000),
  signature: z.string().trim().min(2, "Type your full name to sign."),
  confirm: z.literal(true, { message: "Tick the box to confirm." }),
});
export type ExitInput = z.input<typeof exitSchema>;
export type ExitState = { error?: string; done?: { emailed: boolean; to: string | null; emailError?: string; tasks: number } };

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
