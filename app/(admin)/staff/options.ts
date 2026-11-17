import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { PRIVILEGED_ROLES } from "./schema";

/** Roles the signed-in person may assign, and branches they may assign staff to. */
export async function staffFormOptions(ctx: StaffContext, keepRole?: string) {
  const supabase = await createClient();
  const { data: roles } = await supabase.from("roles").select("key, label").order("sort");
  return {
    roles: (roles ?? [])
      .filter((r) => ctx.isSuperAdmin || !(PRIVILEGED_ROLES as readonly string[]).includes(r.key) || r.key === keepRole)
      .map((r) => ({ id: r.key, label: r.label })),
    branches: ctx.branches.map((b) => ({ id: b.id, label: `${b.name} (${b.code})` })),
  };
}
