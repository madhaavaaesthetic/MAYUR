import { NextResponse } from "next/server";
import { currentPatient } from "@/lib/portal";

/** DPDP: the signed-in patient downloads everything the clinic holds about them (or the family member they manage). */
export async function GET() {
  const me = await currentPatient();
  if (!me) return new NextResponse("Please sign in", { status: 401 });
  const { data, error } = await me.supabase.rpc("patient_data_export", { p_patient: me.patientId });
  if (error || !data) return new NextResponse("Couldn't prepare your data", { status: 500 });
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="my-data-${me.patient.code}.json"`, "Cache-Control": "no-store" },
  });
}
