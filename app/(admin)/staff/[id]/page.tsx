import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { createStaffLogin, resetStaffPassword, setStaffActive, updateStaff } from "../actions";
import { CreateLoginForm, ResetPasswordButton } from "../login-form";
import { staffFormOptions } from "../options";
import { PRIVILEGED_ROLES } from "../schema";
import { StaffForm } from "../staff-form";

export const metadata: Metadata = { title: "Staff member" };

export default async function StaffMemberPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; saved?: string }>;
}) {
  const ctx = await requirePermission("staff", "view");
  const { id } = await params;
  const { created, saved } = await searchParams;

  const supabase = await createClient();
  const [{ data: s }, { data: extra }] = await Promise.all([
    supabase.from("staff_profiles").select("*, roles(label)").eq("id", id).maybeSingle(),
    supabase.from("staff_branches").select("branch_id").eq("staff_id", id),
  ]);
  if (!s) notFound();

  const inScope = ctx.branches.some((b) => b.id === s.home_branch_id);
  const privileged = (PRIVILEGED_ROLES as readonly string[]).includes(s.role_key);
  const editable = can(ctx, "staff", "edit") && inScope && (ctx.isSuperAdmin || !privileged || s.id === ctx.staff.id);
  // Same scope as creating a login; never your own (use Your account → Change password).
  const canReset = !!s.user_id && s.is_active && s.id !== ctx.staff.id && can(ctx, "staff", "edit") && (ctx.isSuperAdmin || (inScope && !privileged));
  const { roles, branches } = await staffFormOptions(ctx, s.id === ctx.staff.id ? s.role_key : undefined);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow={(s.roles as { label: string } | null)?.label ?? s.role_key}
        title={s.full_name}
        actions={
          editable &&
          s.id !== ctx.staff.id && (
            <form action={setStaffActive.bind(null, s.id, !s.is_active)}>
              <button type="submit" className={buttonClass(s.is_active ? "ghost" : "secondary", "sm")}>
                {s.is_active ? "Deactivate (blocks login)" : "Reactivate"}
              </button>
            </form>
          )
        }
      />
      {created && (
        <div className="mb-5">
          <FormMessage tone="success">Staff member added. Create their login below when they need to sign in.</FormMessage>
        </div>
      )}
      {saved && (
        <div className="mb-5">
          <FormMessage tone="success">Changes saved.</FormMessage>
        </div>
      )}
      {!s.is_active && (
        <div className="mb-5">
          <FormMessage>This staff member is inactive and can&apos;t sign in.</FormMessage>
        </div>
      )}

      <Card className="mb-6">
        <CardHeader title="Login" actions={s.user_id ? <Badge tone="success">Has a login</Badge> : <Badge tone="warning">No login</Badge>} />
        <div className="p-5">
          {s.user_id ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-text-muted">
                Signs in with <span className="font-mono text-text">{s.email ?? "their email"}</span>. Deactivating this profile blocks access immediately.
              </p>
              {canReset && <ResetPasswordButton action={resetStaffPassword.bind(null, s.id)} name={s.full_name} />}
            </div>
          ) : editable ? (
            <CreateLoginForm action={createStaffLogin.bind(null, s.id)} defaultEmail={s.email ?? ""} />
          ) : (
            <p className="text-sm text-text-muted">Ask a super admin to create this person&apos;s login.</p>
          )}
        </div>
      </Card>

      {editable ? (
        <StaffForm
          action={updateStaff.bind(null, s.id)}
          initial={{
            full_name: s.full_name,
            role_key: s.role_key,
            home_branch_id: s.home_branch_id,
            extra_branch_ids: (extra ?? []).map((e) => e.branch_id),
            phone: s.phone ?? "",
            email: s.email ?? "",
            specialization: s.specialization ?? "",
            registration_no: s.registration_no ?? "",
          }}
          roles={roles}
          branches={branches}
          submitLabel="Save changes"
          cancelHref="/staff"
        />
      ) : (
        <Card className="p-5 text-sm text-text-muted">You can view this profile but not edit it.</Card>
      )}
    </div>
  );
}
