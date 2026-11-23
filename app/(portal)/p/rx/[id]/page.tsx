import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound, redirect } from "next/navigation";
import { RxSheet } from "@/components/clinical/rx-sheet";
import { PrintButton } from "@/app/(admin)/billing/invoice-actions";
import { isPatientClaims } from "@/lib/auth/portal";
import type { RxItem } from "@/lib/clinical";
import { createClient } from "@/lib/supabase/server";
import { BackLink } from "@/components/ui/back-link";

export const metadata: Metadata = { title: "Prescription" };
export const dynamic = "force-dynamic";

/** Patient's own prescription (RLS returns only rows marked patient-visible). */
export default async function PortalRxPage({ params }: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims || !isPatientClaims(claims.claims)) redirect("/p/login");
  const { id } = await params;
  const { data: rx } = await supabase
    .from("prescriptions")
    .select("id, created_at, items, notes, branch_id, doctor_id, patient_id, consultation_id")
    .eq("id", id)
    .maybeSingle();
  if (!rx) notFound();

  // Letterhead, doctor and diagnosis come from tables patients can't read directly; fetched via the record RPC data.
  const { data: record } = await supabase.rpc("portal_my_record");
  const patient = (record as { patient: { full_name: string; code: string; phone: string | null; gender: string | null; date_of_birth: string | null; business: string } } | null)?.patient;
  if (!patient) notFound();
  const { data: header } = await supabase.rpc("portal_rx_header", { p_prescription: rx.id });
  const h = (header ?? {}) as {
    branch?: { name: string; address: Record<string, string | null> | null; phone: string | null; email: string | null };
    doctor?: { full_name: string; specialization: string | null; registration_no: string | null } | null;
    diagnosis?: string[];
    advice?: string | null;
    follow_up_date?: string | null;
  };

  return (
    <div className="theme-madhaav min-h-screen bg-shell px-4 py-6 text-text print:bg-white print:p-0">
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex justify-between print:hidden">
          <BackLink href="/p">My record</BackLink>
          <PrintButton />
        </div>
        <div className="rounded-[var(--radius-card)] bg-white p-6 shadow-[var(--shadow-card)] print:p-0 print:shadow-none">
          <RxSheet
            d={{
              createdAt: rx.created_at,
              items: rx.items as RxItem[],
              notes: rx.notes,
              branch: h.branch ?? { name: "", address: null, phone: null, email: null },
              business: patient.business,
              doctor: h.doctor ?? null,
              patient,
              diagnosis: h.diagnosis ?? [],
              advice: h.advice ?? null,
              followUpDate: h.follow_up_date ?? null,
            }}
          />
        </div>
      </div>
    </div>
  );
}
