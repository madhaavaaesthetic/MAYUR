"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { can, requireStaff, type StaffContext } from "@/lib/auth/staff";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { PRIVILEGED_ROLES, readStaffForm, staffSchema, type LoginState, type StaffFormState } from "./schema";

function errorsOf(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}

function checkScope(
  ctx: StaffContext,
  data: { role_key: string; home_branch_id: string; extra_branch_ids: string[] },
): Record<string, string> | null {
  if (!ctx.isSuperAdmin && (PRIVILEGED_ROLES as readonly string[]).includes(data.role_key)) {
    return { role_key: "Only a super admin can assign this role." };
  }
  const allowed = new Set(ctx.branches.map((b) => b.id));
  if (!allowed.has(data.home_branch_id)) return { home_branch_id: "You can't add staff to that branch." };
  if (data.extra_branch_ids.some((b) => !allowed.has(b))) return { extra_branch_ids: "You can only assign your own branches." };
  return null;
}

async function syncExtraBranches(staffId: string, homeBranchId: string, wanted: string[]) {
  const supabase = await createClient();
  const target = new Set(wanted.filter((b) => b !== homeBranchId));
  const { data: existing } = await supabase.from("staff_branches").select("branch_id").eq("staff_id", staffId);
  const have = new Set((existing ?? []).map((r) => r.branch_id));
  const toRemove = [...have].filter((b) => !target.has(b));
  const toAdd = [...target].filter((b) => !have.has(b));
  if (toRemove.length) await supabase.from("staff_branches").delete().eq("staff_id", staffId).in("branch_id", toRemove);
  if (toAdd.length) await supabase.from("staff_branches").insert(toAdd.map((branch_id) => ({ staff_id: staffId, branch_id })));
}

export async function createStaff(_prev: StaffFormState, formData: FormData): Promise<StaffFormState> {
  const ctx = await requireStaff();
  const values = readStaffForm(formData);
  if (!can(ctx, "staff", "create")) return { error: "You don't have permission to add staff.", values };

  const parsed = staffSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: errorsOf(parsed.error.issues), values };
  const scopeError = checkScope(ctx, parsed.data);
  if (scopeError) return { fieldErrors: scopeError, values };

  const { extra_branch_ids, ...row } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("staff_profiles")
    .insert({ ...row, phone: row.phone ?? null, email: row.email ?? null, specialization: row.specialization ?? null, registration_no: row.registration_no ?? null, business_id: ctx.staff.businessId })
    .select("id")
    .single();
  if (error) return { error: "Couldn't add the staff member. Please try again.", values };

  await syncExtraBranches(data.id, row.home_branch_id, extra_branch_ids);
  revalidatePath("/staff");
  redirect(`/staff/${data.id}?created=1`);
}

export async function updateStaff(staffId: string, _prev: StaffFormState, formData: FormData): Promise<StaffFormState> {
  const ctx = await requireStaff();
  const values = readStaffForm(formData);
  if (!can(ctx, "staff", "edit")) return { error: "You don't have permission to edit staff.", values };

  const parsed = staffSchema.safeParse(values);
  if (!parsed.success) return { fieldErrors: errorsOf(parsed.error.issues), values };

  const supabase = await createClient();
  const { data: current } = await supabase.from("staff_profiles").select("id, role_key").eq("id", staffId).maybeSingle();
  if (!current) return { error: "Staff member not found.", values };
  // A manager may keep (not grant) a privileged role on their own profile; the database enforces the same rule.
  const keepsOwnRole = staffId === ctx.staff.id && parsed.data.role_key === current.role_key;
  const scopeError = checkScope(ctx, keepsOwnRole ? { ...parsed.data, role_key: "doctor" } : parsed.data);
  if (scopeError) return { fieldErrors: scopeError, values };

  const { extra_branch_ids, ...row } = parsed.data;
  const { error } = await supabase
    .from("staff_profiles")
    .update({ ...row, phone: row.phone ?? null, email: row.email ?? null, specialization: row.specialization ?? null, registration_no: row.registration_no ?? null })
    .eq("id", staffId);
  if (error) return { error: "Couldn't save the changes. Please try again.", values };

  await syncExtraBranches(staffId, row.home_branch_id, extra_branch_ids);
  revalidatePath("/staff");
  redirect(`/staff/${staffId}?saved=1`);
}

export async function setStaffActive(staffId: string, active: boolean) {
  const ctx = await requireStaff();
  if (!can(ctx, "staff", "edit") || staffId === ctx.staff.id) return;
  const supabase = await createClient();
  await supabase.from("staff_profiles").update({ is_active: active }).eq("id", staffId);
  revalidatePath(`/staff/${staffId}`);
}

/** Readable temporary password: no 0/O/1/l/I confusion. */
function temporaryPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const pick = () => {
    // Rejection sampling keeps every character equally likely.
    const limit = 256 - (256 % alphabet.length);
    const byte = new Uint8Array(1);
    do crypto.getRandomValues(byte);
    while (byte[0]! >= limit);
    return alphabet[byte[0]! % alphabet.length];
  };
  return `${Array.from({ length: 4 }, pick).join("")}-${Array.from({ length: 4 }, pick).join("")}-${Array.from({ length: 4 }, pick).join("")}`;
}

export async function createStaffLogin(staffId: string, _prev: LoginState, formData: FormData): Promise<LoginState> {
  const ctx = await requireStaff();
  if (!can(ctx, "staff", "edit")) return { error: "You don't have permission to create logins." };

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address for the login." };

  // Read through the user's own client so RLS decides whether this staff member is in scope.
  const supabase = await createClient();
  const { data: target } = await supabase.from("staff_profiles").select("id, user_id, role_key, home_branch_id").eq("id", staffId).maybeSingle();
  if (!target) return { error: "Staff member not found." };
  if (target.user_id) return { error: "This staff member already has a login." };
  if (!ctx.isSuperAdmin && (PRIVILEGED_ROLES as readonly string[]).includes(target.role_key)) {
    return { error: "Only a super admin can create logins for this role." };
  }
  if (!ctx.branches.some((b) => b.id === target.home_branch_id)) return { error: "This staff member isn't in your branches." };

  const password = temporaryPassword();
  const admin = createAdminClient();
  const { data: created, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { kind: "staff", must_change_password: true } });
  if (error || !created.user) {
    return { error: error?.message?.toLowerCase().includes("already") ? "That email already has a login." : "Couldn't create the login." };
  }

  // Link through the user's client so the staff_profiles update policy still applies.
  const { error: linkError } = await supabase.from("staff_profiles").update({ user_id: created.user.id, email }).eq("id", staffId);
  if (linkError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return { error: "Couldn't link the login to this staff member." };
  }

  // No revalidate here: the form must stay on screen to show the password once. "Done" refreshes the page.
  const mail = await emailCredentials({ to: email, staffId, password, reason: "new", by: ctx.staff.fullName });
  return { created: { email, password, ...mail } };
}

/** Email sign-in details straight to the person (never queued or stored). */
async function emailCredentials(o: { to: string; staffId: string; password: string; reason: "new" | "reset"; by: string | null }) {
  const { sendEmail } = await import("@/lib/integrations/resend");
  const { staffCredentialsEmail } = await import("@/lib/email-templates");
  const { appUrl } = await import("@/lib/site");
  const supabase = await createClient();
  const { data: person } = await supabase.from("staff_profiles").select("full_name").eq("id", o.staffId).maybeSingle();
  const m = staffCredentialsEmail({ origin: await appUrl(), name: person?.full_name ?? null, email: o.to, password: o.password, reason: o.reason, by: o.by });
  try {
    const r = await sendEmail({ audience: "staff", to: o.to, subject: m.subject, html: m.html, text: m.text });
    return "id" in r ? { emailed: true } : { emailed: false, emailError: r.error };
  } catch {
    return { emailed: false, emailError: "Email service unreachable." };
  }
}

/**
 * New temporary password for someone who forgot theirs or never received it. Same scope as creating a
 * login: super admins for anyone; Admin / HR (staff.edit) for non-manager staff in their branches.
 * Not for yourself (use Your account → Change password). They must change it at the next sign-in.
 */
export async function resetStaffPassword(staffId: string): Promise<LoginState> {
  const ctx = await requireStaff();
  if (!can(ctx, "staff", "edit")) return { error: "You don't have permission to reset passwords." };
  const supabase = await createClient();
  const { data: target } = await supabase.from("staff_profiles").select("id, user_id, role_key, home_branch_id, email, is_active").eq("id", staffId).maybeSingle();
  if (!target?.user_id) return { error: "This staff member has no login yet." };
  if (target.id === ctx.staff.id) return { error: "Change your own password from Your account." };
  if (!target.is_active) return { error: "Reactivate this profile before resetting the password." };
  if (!ctx.isSuperAdmin && (PRIVILEGED_ROLES as readonly string[]).includes(target.role_key)) return { error: "Only a super admin can reset this person's password." };
  if (!ctx.isSuperAdmin && !ctx.branches.some((b) => b.id === target.home_branch_id)) return { error: "This staff member isn't in your branches." };

  const admin = createAdminClient();
  const { data: user, error: getErr } = await admin.auth.admin.getUserById(target.user_id);
  if (getErr || !user.user) return { error: "Couldn't find this login." };
  const password = temporaryPassword();
  const { error } = await admin.auth.admin.updateUserById(target.user_id, {
    password,
    app_metadata: { ...user.user.app_metadata, must_change_password: true },
  });
  if (error) return { error: "Couldn't reset the password." };
  const email = user.user.email ?? target.email ?? "";
  const mail = email ? await emailCredentials({ to: email, staffId: target.id, password, reason: "reset", by: ctx.staff.fullName }) : { emailed: false, emailError: "No email on this login." };
  return { created: { email, password, ...mail } };
}
