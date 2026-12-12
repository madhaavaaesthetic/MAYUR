import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export const BRANCH_COOKIE = "mayur_branch";

export type BranchSummary = { id: string; code: string; name: string };

export type StaffContext = {
  userId: string;
  staff: {
    id: string;
    fullName: string;
    email: string | null;
    roleKey: string;
    roleLabel: string;
    businessId: string;
    homeBranchId: string;
  };
  isSuperAdmin: boolean;
  permissions: ReadonlySet<string>;
  /** Branches this person may act in (all branches for super admins). */
  branches: BranchSummary[];
  /** Branch chosen in the top-bar switcher; null = "All branches" (super admins only). */
  activeBranch: BranchSummary | null;
};

/**
 * The signed-in staff member for this request, or null. Cached per request.
 * Mirrors the database helpers (app.has_perm / app.accessible_branch_ids) so the UI hides what RLS would refuse;
 * RLS remains the actual enforcement.
 */
export const getStaffContext = cache(async (): Promise<StaffContext | null> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) return null;

  // One round trip: the profile with its role, permissions and extra branches embedded, alongside the
  // branch list. Every page pays for this, and each trip to the database costs real time from the edge.
  const [{ data: staff }, { data: allBranches }] = await Promise.all([
    supabase
      .from("staff_profiles")
      .select("id, full_name, email, role_key, business_id, home_branch_id, roles(label, role_permissions(module, action)), staff_branches(branch_id)")
      .eq("user_id", userId)
      .eq("is_active", true)
      .maybeSingle(),
    supabase.from("branches").select("id, code, name").eq("is_active", true).order("name"),
  ]);
  if (!staff) return null;

  const isSuperAdmin = staff.role_key === "super_admin";
  const role = staff.roles as { label: string; role_permissions: { module: string; action: string }[] } | null;
  const perms = role?.role_permissions ?? [];
  const extra = (staff.staff_branches ?? []) as { branch_id: string }[];

  const allowed = new Set([staff.home_branch_id, ...extra.map((r) => r.branch_id)]);
  const branches = (allBranches ?? []).filter((b) => isSuperAdmin || allowed.has(b.id));

  const cookieStore = await cookies();
  const chosen = cookieStore.get(BRANCH_COOKIE)?.value;
  const activeBranch =
    chosen === "all" && isSuperAdmin
      ? null
      : (branches.find((b) => b.id === chosen) ?? branches.find((b) => b.id === staff.home_branch_id) ?? branches[0] ?? null);

  return {
    userId,
    staff: {
      id: staff.id,
      fullName: staff.full_name,
      email: staff.email,
      roleKey: staff.role_key,
      roleLabel: role?.label ?? staff.role_key,
      businessId: staff.business_id,
      homeBranchId: staff.home_branch_id,
    },
    isSuperAdmin,
    permissions: new Set(perms.map((p) => `${p.module}.${p.action}`)),
    branches,
    activeBranch,
  };
});

export function can(ctx: StaffContext, module: string, action: string) {
  return ctx.isSuperAdmin || ctx.permissions.has(`${module}.${action}`);
}

/** For pages and server actions: signed-in staff or redirect to login. */
export async function requireStaff() {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login");
  return ctx;
}

/** For pages: staff with a specific permission, otherwise back to the dashboard. */
export async function requirePermission(module: string, action: string) {
  const ctx = await requireStaff();
  if (!can(ctx, module, action)) redirect("/dashboard?denied=1");
  return ctx;
}
