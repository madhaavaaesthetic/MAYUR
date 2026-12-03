import "server-only";
import { createClient } from "@/lib/supabase/server";

export type BranchPerson = { id: string; full_name: string; role_key: string };

/**
 * Active staff who work at a branch (home branch or an extra branch), plus super admins. Use this for
 * every "send to / assign to" list: a task given to someone of another branch can't be opened by them.
 */
export async function staffAtBranch(branchId: string): Promise<BranchPerson[]> {
  const supabase = await createClient();
  const [{ data: staff }, { data: extra }] = await Promise.all([
    supabase.from("staff_profiles").select("id, full_name, role_key, home_branch_id").eq("is_active", true).order("full_name"),
    supabase.from("staff_branches").select("staff_id").eq("branch_id", branchId),
  ]);
  const extraIds = new Set((extra ?? []).map((e) => e.staff_id));
  return (staff ?? [])
    .filter((s) => s.role_key === "super_admin" || s.home_branch_id === branchId || extraIds.has(s.id))
    .map(({ id, full_name, role_key }) => ({ id, full_name, role_key }));
}
