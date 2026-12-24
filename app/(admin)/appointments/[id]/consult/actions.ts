"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { staffAtBranch } from "@/lib/branch-staff";
import { consentsDueFor } from "@/lib/portal-consents";
import { once } from "@/lib/once";
import { availability } from "@/lib/scheduling";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { zonedToday, zonedToUtcIso } from "@/lib/time";

const uuid = z.string().uuid();

const CONSULT_ONLY_BLOCK = "This consultation is saved as \"Consultation only\". To prescribe a procedure, set the outcome to \"Treatment recommended\", confirm the treatment steps (options, risks, suitability) and save first.";

/** Staff who can carry out a procedure. */
const PERFORMER_ROLES = new Set(["technician", "therapist", "doctor"]);

const orderInput = z.object({
  consultAppointmentId: uuid,
  serviceId: uuid,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startMinutes: z.number().int().min(0).max(24 * 60 - 5),
  manual: z.boolean(),
  staffId: uuid,
  products: z.array(z.object({ productId: uuid, qty: z.number().positive().max(10000) })).max(40),
  instructions: z.string().trim().max(2000),
});
export type ProcedureOrderInput = z.infer<typeof orderInput>;

export type ProcedureOrderResult = { error?: string; appointmentId?: string; consents?: string[] };

/**
 * The doctor prescribes a procedure from the consultation: books it with the chosen technician at this
 * clinic, hands them a task carrying the products to use, and puts the consent forms into the patient's
 * portal (the portal derives them from the booked procedure).
 */
/** Books the prescribed procedure once, even if the request arrives twice (see lib/once.ts). */
export async function orderProcedure(raw: ProcedureOrderInput & { submitKey?: string }): Promise<ProcedureOrderResult> {
  const { submitKey, ...input } = raw;
  return once("procedure.order", submitKey, input, () => saveProcedureOrder(input));
}

async function saveProcedureOrder(raw: ProcedureOrderInput): Promise<ProcedureOrderResult> {
  const ctx = await requireStaff();
  if (!can(ctx, "clinical", "create")) return { error: "Only clinical staff can prescribe a procedure." };
  const parsed = orderInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the procedure details." };
  const v = parsed.data;
  const supabase = await createClient();

  const { data: visit } = await supabase.from("appointments").select("id, patient_id, branch_id, patients(full_name)").eq("id", v.consultAppointmentId).maybeSingle();
  if (!visit?.patient_id) return { error: "Couldn't find this visit." };
  if (!ctx.isSuperAdmin && !ctx.branches.some((b) => b.id === visit.branch_id)) return { error: "This visit is at a clinic you don't work at." };
  const patientName = (visit.patients as { full_name: string } | null)?.full_name ?? "patient";

  const people = await staffAtBranch(visit.branch_id);
  const performer = people.find((p) => p.id === v.staffId);
  if (!performer || !PERFORMER_ROLES.has(performer.role_key)) return { error: "Choose a technician, therapist or doctor at this clinic." };

  // A procedure needs the treatment steps (options, risks, suitability) on the consultation, so not while
  // the saved outcome is "Consultation only".
  const { data: savedConsult } = await supabase.from("consultations").select("sop").eq("appointment_id", visit.id).maybeSingle();
  if ((savedConsult?.sop as { outcome?: string } | null)?.outcome === "consult_only") {
    return { error: CONSULT_ONLY_BLOCK };
  }

  const { data: svc } = await supabase.from("services").select("id, code, name, duration_minutes, is_active").eq("id", v.serviceId).maybeSingle();
  if (!svc?.is_active) return { error: "That treatment isn't offered any more." };
  if (svc.code === "CONSULT") return { error: "Choose a procedure, not a consultation." };
  const minutes = Math.min(480, Math.max(10, svc.duration_minutes ?? 30));

  // Same slot check as the booking wizard: the technician may have been booked since the form loaded.
  const { timezone, days } = await availability({ branchId: visit.branch_id, from: v.date, days: 1, durationMinutes: minutes, staffId: v.staffId, roomId: null, staffBooking: true });
  const slot = days[0]?.slots.find((s) => s.start === v.startMinutes);
  if (!(v.manual && can(ctx, "appointments", "manual_slot")) && slot?.status !== "open") {
    return { error: slot?.status === "full" ? "That time just filled up. Pick another slot." : "That time isn't free for them. Pick a slot from the list." };
  }

  if (v.products.length) {
    const { data: known } = await supabase.from("products").select("id").in("id", v.products.map((p) => p.productId)).eq("is_active", true);
    if ((known ?? []).length !== new Set(v.products.map((p) => p.productId)).size) return { error: "One of the products is no longer stocked. Remove it and try again." };
  }

  const startsAt = zonedToUtcIso(v.date, v.startMinutes, timezone);
  const endsAt = new Date(new Date(startsAt).getTime() + minutes * 60_000).toISOString();
  const args = {
    p_branch_id: visit.branch_id,
    p_patient_id: visit.patient_id,
    p_guest_name: null,
    p_guest_phone: null,
    p_type: "procedure",
    p_status: "confirmed",
    p_starts_at: startsAt,
    p_ends_at: endsAt,
    p_staff_id: v.staffId,
    p_room_id: null,
    p_notes: [`Prescribed by ${ctx.staff.fullName} at consultation.`, v.instructions].filter(Boolean).join("\n").slice(0, 1000),
    p_source: "staff",
    p_services: [{ service_id: svc.id, duration_minutes: minutes }],
  };
  const { data: appointmentId, error: bookError } = await supabase.rpc("book_appointment", args as unknown as Parameters<typeof supabase.rpc<"book_appointment">>[1]);
  if (bookError || !appointmentId) {
    return { error: bookError && ["23514", "42501", "P0001", "23P01", "23505"].includes(bookError.code ?? "") ? bookError.message : "Couldn't book the procedure. Please try again." };
  }

  // Prescribed for today: the patient is already here, so they go straight into the technician's queue.
  if (v.date === zonedToday(timezone)) await supabase.from("appointments").update({ status: "checked_in" }).eq("id", appointmentId);

  const { data: consult } = await supabase.from("consultations").select("id").eq("appointment_id", visit.id).maybeSingle();
  const { error: taskError } = await supabase.rpc("create_care_task", {
    p: {
      branch_id: visit.branch_id,
      patient_id: visit.patient_id,
      kind: "procedure",
      title: `${svc.name} — ${patientName}`,
      instructions: v.instructions,
      details: { steps: [], parameters: [], service_id: svc.id, products: v.products.map((p) => ({ product_id: p.productId, qty: p.qty })) },
      priority: "normal",
      due_at: startsAt,
      assigned_staff_id: v.staffId,
      assigned_role: null,
      appointment_id: appointmentId,
      consultation_id: consult?.id ?? null,
      prescription_id: null,
      package_session_id: null,
    },
  });

  // Consent forms for this procedure now show in the portal; tell the patient so they can read them first.
  let consents: string[] = [];
  try {
    consents = await consentsDueFor(visit.patient_id, ctx.staff.businessId, { type: "procedure", serviceIds: [svc.id] });
    if (consents.length) {
      await createAdminClient()
        .from("patient_notifications")
        .insert({ patient_id: visit.patient_id, title: "Please read and sign your consent form", body: `Before your ${svc.name}: ${consents.join(", ")}.`, link: "/p/consents" });
    }
  } catch {
    // The forms are still in the portal; only the reminder failed.
  }

  revalidatePath(`/appointments/${visit.id}/consult`);
  revalidatePath("/appointments");
  revalidatePath("/tasks");
  revalidatePath(`/patients/${visit.patient_id}`);
  return {
    appointmentId,
    consents,
    ...(taskError ? { error: `Booked with ${performer.full_name}, but the task didn't go through: ${taskError.message}` } : {}),
  };
}

/**
 * The doctor ends the consultation visit from the consultation page. A patient who only wanted advice is
 * not bound to a procedure: the visit closes as "Consultation only". If a procedure was prescribed, the
 * consultation still closes (the procedure has its own appointment and task).
 */
export async function finishConsultation(appointmentId: string): Promise<{ error?: string; outcome?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "clinical", "create")) return { error: "Only the doctor can finish the consultation." };
  const id = uuid.safeParse(appointmentId);
  if (!id.success) return { error: "Unknown visit." };
  const supabase = await createClient();

  const { data: visit } = await supabase.from("appointments").select("id, status, patient_id").eq("id", id.data).maybeSingle();
  if (!visit) return { error: "Couldn't find this visit." };
  if (visit.status === "completed") return { outcome: "Already finished." };
  if (!["scheduled", "confirmed", "checked_in", "engaged"].includes(visit.status)) return { error: `This visit is ${visit.status.replace("_", " ")}; it can't be finished.` };

  const { data: consult } = await supabase.from("consultations").select("id, sop, follow_up_date").eq("appointment_id", visit.id).maybeSingle();
  if (!consult) return { error: "Save the consultation first, then finish the visit." };

  const { count: procedures } = await supabase.from("care_tasks").select("id", { count: "exact", head: true }).eq("consultation_id", consult.id).eq("kind", "procedure").neq("status", "cancelled");
  const outcome = procedures ? "Procedure prescribed" : "Consultation only — no procedure";
  const sop = (consult.sop ?? {}) as Record<string, unknown>;
  // A prescribed procedure needs the treatment steps (options, risks, suitability) on the consultation.
  if (procedures && sop.outcome === "consult_only") {
    return { error: "A procedure was prescribed: set the outcome to \"Treatment recommended\", confirm the treatment steps and save, then finish." };
  }
  // Record the outcome so reports and the next doctor see why the visit ended here.
  if (!String(sop.next_step ?? "").trim()) {
    await supabase.from("consultations").update({ sop: { ...sop, next_step: outcome } }).eq("id", consult.id);
  }

  // Status moves one step at a time: scheduled/confirmed → checked in → completed.
  if (visit.status === "scheduled" || visit.status === "confirmed") {
    const { error } = await supabase.from("appointments").update({ status: "checked_in" }).eq("id", visit.id);
    if (error) return { error: error.code === "23514" ? error.message : "Couldn't check the patient in." };
  }
  const { error } = await supabase.from("appointments").update({ status: "completed" }).eq("id", visit.id);
  if (error) return { error: error.code === "23514" ? error.message : "Couldn't finish the visit." };

  revalidatePath(`/appointments/${visit.id}`);
  revalidatePath(`/appointments/${visit.id}/consult`);
  revalidatePath("/appointments");
  if (visit.patient_id) revalidatePath(`/patients/${visit.patient_id}`);
  return { outcome };
}
