import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { UserPlus } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Avatar, Badge, Card, PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { formatPhone } from "@/lib/utils";

export const metadata: Metadata = { title: "Staff" };

export default async function StaffPage() {
  const ctx = await requirePermission("staff", "view");
  const supabase = await createClient();
  const [{ data: staff }, { data: extra }] = await Promise.all([
    supabase
      .from("staff_profiles")
      .select("id, full_name, role_key, specialization, phone, user_id, is_active, employment_status, home:branches!staff_profiles_home_branch_id_fkey(code), roles(label, sort)")
      .order("is_active", { ascending: false })
      .order("full_name"),
    supabase.from("staff_branches").select("staff_id, branches(code)"),
  ]);

  const extraByStaff = new Map<string, string[]>();
  for (const row of extra ?? []) {
    const code = (row.branches as { code: string } | null)?.code;
    if (code) extraByStaff.set(row.staff_id, [...(extraByStaff.get(row.staff_id) ?? []), code]);
  }
  const visible = staff ?? [];

  return (
    <>
      <PageHeader
        eyebrow={`${visible.filter((s) => s.is_active).length} active`}
        title="Staff"
        actions={
          can(ctx, "staff", "create") && (
            <Link href="/staff/new" className={buttonClass()}>
              <UserPlus className="size-4" aria-hidden /> Add staff
            </Link>
          )
        }
      />
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-surface-sunken text-left">
              <tr className="eyebrow !text-[11px]">
                <th className="px-5 py-3 font-semibold">Name</th>
                <th className="px-5 py-3 font-semibold">Role</th>
                <th className="px-5 py-3 font-semibold">Branches</th>
                <th className="px-5 py-3 font-semibold">Mobile</th>
                <th className="px-5 py-3 font-semibold">Login</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visible.map((s) => {
                const home = (s.home as { code: string } | null)?.code;
                const role = s.roles as { label: string } | null;
                return (
                  <tr key={s.id} className={s.is_active ? "hover:bg-shell" : "opacity-60 hover:bg-shell"}>
                    <td className="px-5 py-3">
                      <Link href={`/staff/${s.id}`} className="flex items-center gap-3">
                        <Avatar name={s.full_name} />
                        <span>
                          <span className="block font-semibold text-text hover:text-primary">{s.full_name}</span>
                          {s.specialization && <span className="block text-xs text-text-muted">{s.specialization}</span>}
                        </span>
                      </Link>
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone={s.role_key === "super_admin" ? "gold" : "neutral"}>{role?.label ?? s.role_key}</Badge>
                    </td>
                    <td className="px-5 py-3">
                      <span className="font-semibold">{home}</span>
                      {extraByStaff.get(s.id)?.length ? <span className="text-text-muted"> + {extraByStaff.get(s.id)!.join(", ")}</span> : null}
                    </td>
                    <td className="px-5 py-3 tabular-nums">{formatPhone(s.phone)}</td>
                    <td className="px-5 py-3">
                      {s.employment_status === "suspended" ? (
                        <Badge tone="warning">Suspended</Badge>
                      ) : s.employment_status && s.employment_status !== "active" ? (
                        <Badge>{s.employment_status === "terminated" ? "Terminated" : s.employment_status === "resigned" ? "Resigned" : "Left"}</Badge>
                      ) : !s.is_active ? (
                        <Badge>Inactive</Badge>
                      ) : s.user_id ? (
                        <Badge tone="success">Active</Badge>
                      ) : (
                        <Badge tone="warning">No login</Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
