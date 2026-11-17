import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth/staff";
import { createPatient } from "../actions";
import { listDoctors } from "../data";
import { PatientForm } from "../patient-form";

export const metadata: Metadata = { title: "Register patient" };

export default async function NewPatientPage() {
  const ctx = await requirePermission("patients", "create");
  const doctors = await listDoctors();

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Patients" title="Register a patient" />
      <PatientForm
        action={createPatient}
        branches={ctx.branches.map((b) => ({ id: b.id, label: `${b.name} (${b.code})` }))}
        defaultBranchId={ctx.activeBranch?.id ?? ctx.staff.homeBranchId}
        doctors={doctors}
        submitLabel="Register patient"
        cancelHref="/patients"
      />
    </div>
  );
}
