import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui/card";
import { RxSheet } from "@/components/clinical/rx-sheet";
import { requirePermission } from "@/lib/auth/staff";
import type { RxItem } from "@/lib/clinical";
import { createClient } from "@/lib/supabase/server";
import { PrintButton } from "../../billing/invoice-actions";
import { BackLink } from "@/components/ui/back-link";

export const metadata: Metadata = { title: "Prescription" };

export default async function PrescriptionPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("clinical", "view");
  const { id } = await params;
  const supabase = await createClient();
  const { data: rx } = await supabase
    .from("prescriptions")
    .select(
      "id, created_at, items, notes, appointment_id, branches(name, address, phone, email), businesses(name, legal_name), doctor:staff_profiles!prescriptions_doctor_id_fkey(full_name, specialization, registration_no), patients(full_name, code, gender, date_of_birth, phone, medical_history, medical_history_declared_at), consultations(diagnosis, advice, follow_up_date)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!rx) notFound();
  const c = rx.consultations as { diagnosis: string[]; advice: string | null; follow_up_date: string | null } | null;
  const biz = rx.businesses as { name: string; legal_name: string | null };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex justify-between print:hidden">
        {rx.appointment_id ? (
          <BackLink href={`/appointments/${rx.appointment_id}/consult`}>Consultation</BackLink>
        ) : (
          <span />
        )}
        <PrintButton />
      </div>
      <Card className="p-8 print:border-0 print:p-0 print:shadow-none">
        <RxSheet
          d={{
            createdAt: rx.created_at,
            items: rx.items as RxItem[],
            notes: rx.notes,
            branch: rx.branches as never,
            business: biz.legal_name || biz.name,
            doctor: rx.doctor as never,
            patient: rx.patients as never,
            allergies: allergiesLine(rx.patients as { medical_history: unknown; medical_history_declared_at: string | null } | null),
            diagnosis: c?.diagnosis ?? [],
            advice: c?.advice ?? null,
            followUpDate: c?.follow_up_date ?? null,
          }}
        />
      </Card>
    </div>
  );
}

/** "None" once the history is declared without allergies; null (line hidden) if never declared. */
function allergiesLine(p: { medical_history: unknown; medical_history_declared_at: string | null } | null) {
  if (!p?.medical_history_declared_at) return null;
  const a = (p.medical_history as { allergies?: string | null } | null)?.allergies?.trim();
  return a ? a : "None";
}
