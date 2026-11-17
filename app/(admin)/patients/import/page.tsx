import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth/staff";
import { ImportWizard } from "./import-wizard";

export const metadata: Metadata = { title: "Import patients" };

export default async function ImportPatientsPage() {
  const ctx = await requirePermission("patients", "create");
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader eyebrow="Patients" title="Import patients from a spreadsheet" />
      <ImportWizard
        branches={ctx.branches.map((b) => ({ id: b.id, label: `${b.name} (${b.code})` }))}
        defaultBranchId={ctx.activeBranch?.id ?? ctx.staff.homeBranchId}
      />
    </div>
  );
}
