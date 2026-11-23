import type { Metadata } from "next";
import { Card, CardHeader } from "@/components/ui/card";
import { BackLink } from "@/components/ui/back-link";
import type { MedicalHistory } from "@/config/sop";
import { requirePatient } from "@/lib/portal";
import { createAdminClient } from "@/lib/supabase/admin";
import { HealthForm } from "./health-form";

export const metadata: Metadata = { title: "Health details" };

/** The patient keeps their own medical history current; reception and the doctor review it at the visit. */
export default async function HealthPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const me = await requirePatient();
  const { next } = await searchParams;
  // Only same-portal paths are allowed as the "continue to" target.
  const safeNext = next && /^\/p(\/[\w\-/?=&.]*)?$/.test(next) && !next.startsWith("//") ? next : null;
  const { data: p } = await createAdminClient().from("patients").select("gender, medical_history, medical_history_declared_at").eq("id", me.patientId).single();
  const mh = (p?.medical_history ?? null) as MedicalHistory | null;
  const declared = !!p?.medical_history_declared_at;
  const initial: Record<string, string> = {
    gender: p?.gender ?? "",
    mh_conditions: mh?.conditions ?? "",
    mh_conditions_none: declared && mh && !mh.conditions ? "on" : "",
    mh_allergies: mh?.allergies ?? "",
    mh_allergies_none: declared && mh && !mh.allergies ? "on" : "",
    mh_medications: mh?.medications ?? "",
    mh_medications_none: declared && mh && !mh.medications ? "on" : "",
    mh_pregnancy: mh?.pregnancy ?? "",
    mh_notes: mh?.notes ?? "",
  };
  return (
    <>
      <BackLink href="/p/me">My profile</BackLink>
      <Card>
        <CardHeader eyebrow="Before your visit" title="Health details" />
        <div className="px-5 pb-5">
          <p className="mb-5 text-sm text-text-muted">
            {declared ? "Keep this up to date, especially new medicines or allergies." : "Please fill this in before your visit. It helps the doctor treat you safely."} Only the clinic&apos;s medical team sees it.
          </p>
          <HealthForm initial={initial} genderLocked={!!p?.gender} next={safeNext} />
        </div>
      </Card>
    </>
  );
}
