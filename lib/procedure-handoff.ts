import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { pendingConsents } from "@/lib/portal-consents";

type Db = Awaited<ReturnType<typeof createClient>>;

/**
 * After a procedure appointment is booked without a doctor's order (procedure-only booking or walk-in):
 * give the person doing it a task carrying the service's usual products, and tell the patient if a consent
 * form is waiting in their portal. Same hand-off the doctor's "Prescribe procedure" makes.
 * Failures here never undo the booking; the caller gets a note to show.
 */
export async function handOffProcedure(
  supabase: Db,
  input: {
    businessId: string;
    branchId: string;
    patientId: string;
    patientName: string;
    appointmentId: string;
    serviceIds: string[];
    staffId: string;
    startsAt: string;
    instructions?: string;
  },
): Promise<{ note?: string; consents: string[] }> {
  const { data: svcs } = input.serviceIds.length ? await supabase.from("services").select("id, name").in("id", input.serviceIds) : { data: [] };
  const { data: recipes } = input.serviceIds.length ? await supabase.from("consumption_recipes").select("service_id, items").in("service_id", input.serviceIds) : { data: [] };
  const products = (recipes ?? []).flatMap((r) => (r.items ?? []) as { product_id: string; qty: number }[]);
  const title = `${(svcs ?? []).map((s) => s.name).join(", ") || "Procedure"} — ${input.patientName}`.slice(0, 140);

  const { error } = await supabase.rpc("create_care_task", {
    p: {
      branch_id: input.branchId,
      patient_id: input.patientId,
      kind: "procedure",
      title,
      instructions: input.instructions ?? "",
      details: { steps: [], parameters: [], service_id: input.serviceIds[0] ?? null, products },
      priority: "normal",
      due_at: input.startsAt,
      assigned_staff_id: input.staffId,
      assigned_role: null,
      appointment_id: input.appointmentId,
      consultation_id: null,
      prescription_id: null,
      package_session_id: null,
    },
  });

  let consents: string[] = [];
  try {
    consents = (await pendingConsents(input.patientId, input.businessId)).filter((c) => c.appointment?.id === input.appointmentId && !c.optional).map((c) => c.title);
    if (consents.length) {
      await createAdminClient()
        .from("patient_notifications")
        .insert({ patient_id: input.patientId, title: "Please read and sign your consent form", body: `Before your ${(svcs ?? []).map((s) => s.name).join(", ") || "procedure"}: ${consents.join(", ")}.`, link: "/p/consents" });
    }
  } catch {
    // The forms are still in the portal; only the reminder failed.
  }
  return { consents, ...(error ? { note: `Booked, but the task for the technician didn't go through: ${error.message}` } : {}) };
}
