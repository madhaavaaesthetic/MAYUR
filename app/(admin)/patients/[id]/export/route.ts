import { NextResponse } from "next/server";
import { getStaffContext } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";

/** DPDP data export for a patient (super admin or patients.export); permission is enforced in the database too. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getStaffContext();
  if (!ctx) return new NextResponse("Sign in first", { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse("Not found", { status: 404 });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("patient_data_export", { p_patient: id });
  if (error || !data) return new NextResponse("You can't export this record", { status: 403 });
  const code = (data as { patient?: { code?: string } }).patient?.code ?? id;
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="patient-data-${code}.json"`, "Cache-Control": "no-store" },
  });
}
