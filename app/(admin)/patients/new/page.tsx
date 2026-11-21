import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { createPatient } from "../actions";
import { listDoctors } from "../data";
import { PatientForm } from "../patient-form";

export const metadata: Metadata = { title: "Register patient" };

const ENQUIRY_TO_PATIENT_SOURCE: Record<string, string> = {
  walk_in: "Walk-in",
  call: "Phone call",
  whatsapp: "WhatsApp",
  website: "Website",
  instagram: "Instagram",
  google: "Google",
  referral: "Referral",
  doctor: "Referral",
};

/** ?enquiry= prefills name / phone / email / source; the enquiry links itself to the patient by phone (DB trigger). */
export default async function NewPatientPage({ searchParams }: { searchParams: Promise<{ enquiry?: string }> }) {
  const ctx = await requirePermission("patients", "create");
  const sp = await searchParams;
  const doctors = await listDoctors();

  let initial: Record<string, string> | undefined;
  let branchId = ctx.activeBranch?.id ?? ctx.staff.homeBranchId;
  if (sp.enquiry && /^[0-9a-f-]{36}$/i.test(sp.enquiry)) {
    const supabase = await createClient();
    const { data: e } = await supabase.from("enquiries").select("name, phone, email, source, branch_id").eq("id", sp.enquiry).maybeSingle();
    if (e) {
      initial = { full_name: e.name, phone: e.phone ?? "", email: e.email ?? "", source: ENQUIRY_TO_PATIENT_SOURCE[e.source] ?? "Other" };
      if (ctx.branches.some((b) => b.id === e.branch_id)) branchId = e.branch_id;
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Patients" title="Register a patient" />
      <PatientForm
        action={createPatient}
        initial={initial}
        branches={ctx.branches.map((b) => ({ id: b.id, label: `${b.name} (${b.code})` }))}
        defaultBranchId={branchId}
        doctors={doctors}
        submitLabel="Register patient"
        cancelHref={sp.enquiry ? `/enquiries/${sp.enquiry}` : "/patients"}
      />
    </div>
  );
}
