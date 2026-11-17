import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth/staff";
import { createStaff } from "../actions";
import { staffFormOptions } from "../options";
import { StaffForm } from "../staff-form";

export const metadata: Metadata = { title: "Add staff" };

export default async function NewStaffPage() {
  const ctx = await requirePermission("staff", "create");
  const { roles, branches } = await staffFormOptions(ctx);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Staff" title="Add a staff member" />
      <StaffForm
        action={createStaff}
        initial={{ home_branch_id: ctx.activeBranch?.id ?? ctx.staff.homeBranchId, extra_branch_ids: [] }}
        roles={roles}
        branches={branches}
        submitLabel="Add staff member"
        cancelHref="/staff"
      />
    </div>
  );
}
