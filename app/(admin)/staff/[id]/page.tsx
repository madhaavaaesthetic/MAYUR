import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/utils";
import { createStaffLogin, resetStaffPassword, updateStaff } from "../actions";
import { ExitForm, ReinstateForm } from "../exit-form";
import { CreateLoginForm, ResetPasswordButton } from "../login-form";
import { staffFormOptions } from "../options";
import { canManageRole, EXIT_KINDS, type ExitKindKey } from "../schema";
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
  const manageable = canManageRole(ctx, s.role_key);
  const editable = can(ctx, "staff", "edit") && inScope && (manageable || s.id === ctx.staff.id);
  // Same scope as creating a login; never your own (use Your account → Change password).
  const canReset = !!s.user_id && s.is_active && s.id !== ctx.staff.id && can(ctx, "staff", "edit") && (ctx.isSuperAdmin || (inScope && manageable));
  // Removing / suspending / reinstating: super admin (anyone) or Center Head (her center, roles below her).
  const canExit = can(ctx, "staff", "remove") && s.id !== ctx.staff.id && manageable && (ctx.isSuperAdmin || inScope);
  const status = (s.employment_status ?? (s.is_active ? "active" : "left")) as "active" | ExitKindKey;
  const recorder = s.exit_recorded_by ? (await supabase.from("staff_profiles").select("full_name").eq("id", s.exit_recorded_by).maybeSingle()).data?.full_name ?? null : null;
  const { roles, branches } = await staffFormOptions(ctx, s.id === ctx.staff.id ? s.role_key : undefined);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow={(s.roles as { label: string } | null)?.label ?? s.role_key}
        title={s.full_name}
        actions={status !== "active" ? <Badge tone={status === "suspended" ? "warning" : "danger"}>{EXIT_KINDS[status].label}</Badge> : undefined}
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
      {!s.is_active && status === "active" && (
        <div className="mb-5">
          <FormMessage>This staff member is inactive and can&apos;t sign in.</FormMessage>
        </div>
      )}

      {(status !== "active" || canExit) && (
        <Card className="mb-6">
          <CardHeader title="Employment" eyebrow={status === "active" ? "Working" : EXIT_KINDS[status].label} />
          <div className="flex flex-col gap-4 p-5 text-sm">
            {status !== "active" && (
              <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                <div>
                  <dt className="text-text-muted">{status === "suspended" ? "Suspended from" : "Effective date"}</dt>
                  <dd className="font-semibold">{s.exit_effective_on ? formatDate(s.exit_effective_on) : s.left_on ? formatDate(s.left_on) : "—"}</dd>
                </div>
                <div>
                  <dt className="text-text-muted">Recorded by</dt>
                  <dd className="font-semibold">
                    {recorder ?? "—"}
                    {s.exit_recorded_at ? <span className="font-normal text-text-muted"> · {formatDateTime(s.exit_recorded_at)}</span> : null}
                  </dd>
                </div>
                {s.exit_reason && (
                  <div className="sm:col-span-2">
                    <dt className="text-text-muted">Reason</dt>
                    <dd>{s.exit_reason}</dd>
                  </div>
                )}
                {s.exit_remarks && (
                  <div className="sm:col-span-2">
                    <dt className="text-text-muted">Remarks</dt>
                    <dd className="whitespace-pre-wrap">{s.exit_remarks}</dd>
                  </div>
                )}
              </dl>
            )}
            {canExit && status === "active" && <ExitForm staffId={s.id} name={s.full_name} email={s.email} signer={ctx.staff.fullName} allowSuspend />}
            {canExit && status === "suspended" && (
              <div className="flex flex-wrap gap-3">
                <ReinstateForm staffId={s.id} name={s.full_name} signer={ctx.staff.fullName} />
                <ExitForm staffId={s.id} name={s.full_name} email={s.email} signer={ctx.staff.fullName} allowSuspend={false} />
              </div>
            )}
            {canExit && status !== "active" && status !== "suspended" && ctx.isSuperAdmin && <ReinstateForm staffId={s.id} name={s.full_name} signer={ctx.staff.fullName} />}
          </div>
        </Card>
      )}

      <Card className="mb-6">
        <CardHeader title="Login" actions={s.user_id ? <Badge tone="success">Has a login</Badge> : <Badge tone="warning">No login</Badge>} />
        <div className="p-5">
          {s.user_id ? (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-text-muted">
                Signs in with <span className="font-mono text-text">{s.email ?? "their email"}</span>. Removing or suspending this person (below) blocks access immediately.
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
