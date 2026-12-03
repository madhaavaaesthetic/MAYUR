"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { can, requireStaff, type StaffContext } from "@/lib/auth/staff";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { uuidv7 } from "@/lib/utils";
import { canManageRole, EXIT_KINDS, exitSchema, readStaffForm, staffSchema, type ExitInput, type ExitState, type LoginState, type StaffFormState } from "./schema";

function errorsOf(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}

function checkScope(
  ctx: StaffContext,
  data: { role_key: string; home_branch_id: string; extra_branch_ids: string[] },
): Record<string, string> | null {
  if (!canManageRole(ctx, data.role_key)) {
    return { role_key: ctx.staff.roleKey === "branch_manager" ? "Only a super admin can assign this role." : "Only a super admin or the Center Head can assign this role." };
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
  // No RETURNING: it is checked against the SELECT policy, whose visible_staff_ids() snapshot doesn't
  // contain the new row yet, so every non-super-admin insert was rejected. The id is generated here.
  const id = uuidv7();
  const { error } = await supabase
    .from("staff_profiles")
    .insert({ ...row, id, phone: row.phone ?? null, email: row.email ?? null, specialization: row.specialization ?? null, registration_no: row.registration_no ?? null, business_id: ctx.staff.businessId });
  if (error) return { error: "Couldn't add the staff member. Please try again.", values };

  await syncExtraBranches(id, row.home_branch_id, extra_branch_ids);
  revalidatePath("/staff");
  redirect(`/staff/${id}?created=1`);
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

const TASK_ROLE_KEYS = ["technician", "therapist", "doctor", "pharmacist", "counsellor", "front_desk", "branch_manager"];
const sameName = (a: string, b: string) => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();
const istStamp = () => new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
const longDate = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

type Target = {
  id: string;
  full_name: string;
  email: string | null;
  user_id: string | null;
  role_key: string;
  business_id: string;
  home_branch_id: string;
  employee_code: string | null;
  joined_on: string | null;
  employment_status: string;
  roles: { label: string } | null;
  home: { name: string; phone: string | null; email: string | null } | null;
  businesses: { name: string; legal_name: string | null } | null;
};

/** The person being removed / reinstated, read through RLS (so it must be someone you can see), plus scope checks. */
async function exitTarget(staffId: string): Promise<{ ctx: StaffContext; t: Target } | { error: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "staff", "remove")) return { error: "Only a super admin or the Center Head can remove, suspend or reinstate staff." };
  if (staffId === ctx.staff.id) return { error: "You can't change your own employment status." };
  const supabase = await createClient();
  const { data } = await supabase
    .from("staff_profiles")
    .select("id, full_name, email, user_id, role_key, business_id, home_branch_id, employee_code, joined_on, employment_status, roles(label), home:branches!staff_profiles_home_branch_id_fkey(name, phone, email), businesses(name, legal_name)")
    .eq("id", staffId)
    .maybeSingle();
  const t = data as Target | null;
  if (!t) return { error: "Staff member not found." };
  if (!canManageRole(ctx, t.role_key)) return { error: "Only a super admin can remove or reinstate someone with this role." };
  if (!ctx.isSuperAdmin && !ctx.branches.some((b) => b.id === t.home_branch_id)) return { error: "This staff member isn't in your center." };
  return { ctx, t };
}

/** In-app note (also emailed by the dispatcher) to super admins and the branch's Center Head, except the actor. */
async function tellManagers(ctx: StaffContext, t: Target, title: string, body: string) {
  const admin = createAdminClient();
  const { data: people } = await admin
    .from("staff_profiles")
    .select("id")
    .eq("business_id", t.business_id)
    .eq("is_active", true)
    .or(`role_key.eq.super_admin,and(role_key.eq.branch_manager,home_branch_id.eq.${t.home_branch_id})`);
  const rows = (people ?? []).filter((p) => p.id !== ctx.staff.id).map((p) => ({ business_id: t.business_id, recipient_staff_id: p.id, kind: "system", title, body, link: `/staff/${t.id}` }));
  if (rows.length) await admin.from("staff_notifications").insert(rows);
}

async function sendExitLetter(ctx: StaffContext, t: Target, kind: "resigned" | "left" | "suspended" | "terminated" | "reinstated", effectiveOn: string, reason: string | null, remarks: string) {
  let to = t.email;
  if (!to && t.user_id) to = (await createAdminClient().auth.admin.getUserById(t.user_id)).data.user?.email ?? null;
  if (!to) return { emailed: false, to: null, emailError: "No email address on this profile." };
  const { sendEmail } = await import("@/lib/integrations/resend");
  const { staffExitEmail } = await import("@/lib/email-templates");
  const { appUrl } = await import("@/lib/site");
  const signerBranch = ctx.activeBranch?.name ?? ctx.branches.find((b) => b.id === ctx.staff.homeBranchId)?.name ?? "";
  const contact = [t.home?.phone, t.home?.email].filter(Boolean).join(" · ") || null;
  const m = staffExitEmail({
    origin: await appUrl(),
    kind,
    name: t.full_name,
    employeeCode: t.employee_code,
    role: t.roles?.label ?? t.role_key,
    branch: t.home?.name ?? "",
    business: t.businesses?.legal_name || t.businesses?.name || "Madhaav Aesthetic",
    joinedOn: t.joined_on ? longDate(t.joined_on) : null,
    effectiveOn: longDate(effectiveOn),
    reason,
    remarks,
    signer: { name: ctx.staff.fullName, role: ctx.staff.roleLabel, branch: signerBranch },
    signedAt: istStamp(),
    contact,
  });
  try {
    const r = await sendEmail({ audience: "staff", to, subject: m.subject, html: m.html, text: m.text, replyTo: ctx.staff.email ?? t.home?.email ?? undefined });
    return "id" in r ? { emailed: true, to } : { emailed: false, to, emailError: r.error };
  } catch {
    return { emailed: false, to, emailError: "Email service unreachable." };
  }
}

/**
 * Remove (resigned / left / terminated) or suspend a staff member: profile switched off, login blocked,
 * their open tasks passed back to their team, managers told, and a signed letter emailed to the person.
 * Super admins: anyone. Center Head: staff of her center below her.
 */
export async function offboardStaff(staffId: string, input: ExitInput): Promise<ExitState> {
  const parsed = exitSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const v = parsed.data;
  const r = await exitTarget(staffId);
  if ("error" in r) return { error: r.error };
  const { ctx, t } = r;
  if (!sameName(v.signature, ctx.staff.fullName)) return { error: `Sign by typing your full name exactly as "${ctx.staff.fullName}".` };
  if (t.employment_status !== "active" && !(t.employment_status === "suspended" && v.kind !== "suspended")) {
    return { error: t.employment_status === "suspended" ? "This person is already suspended." : "This person has already been removed." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("staff_profiles")
    .update({
      is_active: false,
      employment_status: v.kind,
      exit_reason: v.reason,
      exit_remarks: v.remarks,
      exit_effective_on: v.effectiveOn,
      exit_recorded_by: ctx.staff.id,
      exit_recorded_at: new Date().toISOString(),
      ...(v.kind === "suspended" ? {} : { left_on: v.effectiveOn }),
    })
    .eq("id", staffId);
  if (error) return { error: error.code === "42501" ? error.message : "Couldn't save. Please try again." };

  const admin = createAdminClient();
  // Block the login (an active session also loses access at once: the app only admits active profiles).
  if (t.user_id) await admin.auth.admin.updateUserById(t.user_id, { ban_duration: "876000h" });
  // Their open work goes back to their team so nothing is stuck with someone who can't sign in.
  const { count } = await admin
    .from("care_tasks")
    .update({ assigned_staff_id: null, assigned_role: TASK_ROLE_KEYS.includes(t.role_key) ? t.role_key : "branch_manager", status: "open", started_at: null, started_by: null }, { count: "exact" })
    .eq("assigned_staff_id", staffId)
    .in("status", ["open", "in_progress"]);

  const label = EXIT_KINDS[v.kind].verb;
  await tellManagers(ctx, t, `${label}: ${t.full_name}`, `${ctx.staff.fullName} · effective ${longDate(v.effectiveOn)} · ${v.reason}`);
  const mail = await sendExitLetter(ctx, t, v.kind, v.effectiveOn, v.reason, v.remarks);
  // No revalidatePath here: it re-renders the page at once, which unmounts the form and hides the result
  // (whether the letter was emailed). The result's "Done" button refreshes the page.
  return { done: { ...mail, tasks: count ?? 0 } };
}

/** Lift a suspension (super admins may also bring back someone who left). Login unblocked, letter emailed. */
export async function reinstateStaff(staffId: string, input: { remarks: string; signature: string; effectiveOn: string }): Promise<ExitState> {
  const r = await exitTarget(staffId);
  if ("error" in r) return { error: r.error };
  const { ctx, t } = r;
  if (t.employment_status === "active") return { error: "This person is already active." };
  if (t.employment_status !== "suspended" && !ctx.isSuperAdmin) return { error: "Only a super admin can bring back someone who has left." };
  const remarks = input.remarks.trim();
  if (remarks.length < 5) return { error: "Write a short remark for the letter." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.effectiveOn)) return { error: "Choose the date they resume." };
  if (!sameName(input.signature, ctx.staff.fullName)) return { error: `Sign by typing your full name exactly as "${ctx.staff.fullName}".` };

  const supabase = await createClient();
  const { error } = await supabase
    .from("staff_profiles")
    .update({ is_active: true, employment_status: "active", left_on: null, exit_reason: null, exit_remarks: null, exit_effective_on: null, exit_recorded_by: null, exit_recorded_at: null })
    .eq("id", staffId);
  if (error) return { error: error.code === "42501" ? error.message : "Couldn't save. Please try again." };
  if (t.user_id) await createAdminClient().auth.admin.updateUserById(t.user_id, { ban_duration: "none" });

  await tellManagers(ctx, t, `Reinstated: ${t.full_name}`, `${ctx.staff.fullName} · from ${longDate(input.effectiveOn)}`);
  const mail = await sendExitLetter(ctx, t, "reinstated", input.effectiveOn, null, remarks);
  // See offboardStaff: the result stays on screen until "Done".
  return { done: { ...mail, tasks: 0 } };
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
  if (!canManageRole(ctx, target.role_key)) {
    return { error: "You can't create a login for this role." };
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
  if (!canManageRole(ctx, target.role_key)) return { error: "You can't reset this person's password." };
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
