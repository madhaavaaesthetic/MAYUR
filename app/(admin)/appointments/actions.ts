"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { availability } from "@/lib/scheduling";
import { handOffProcedure } from "@/lib/procedure-handoff";
import { createClient } from "@/lib/supabase/server";
import { once } from "@/lib/once";
import { zonedToUtcIso } from "@/lib/time";
import { normalizeIndianPhone, uuidv7 } from "@/lib/utils";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

async function branchOf(branchId: string) {
  const ctx = await requireStaff();
  if (!ctx.branches.some((b) => b.id === branchId)) throw new Error("Branch not accessible");
  return ctx;
}

/** DB trigger messages are safe to show; anything else becomes a generic message. */
function friendly(error: { message: string; code?: string } | null, fallback: string) {
  if (!error) return fallback;
  if (/violates (check|row-level|exclusion)/.test(error.message)) return fallback;
  if (error.code === "23514" || error.code === "42501" || error.code === "23505") return error.message.replace(/^ERROR:\s*/i, "");
  return fallback;
}

// ───────── Wizard helpers ─────────

export async function fetchAvailability(input: {
  branchId: string;
  from: string;
  days: number;
  durationMinutes: number;
  staffId?: string | null;
  roomId?: string | null;
  excludeAppointmentId?: string;
}) {
  const ctx = await branchOf(uuid.parse(input.branchId));
  if (!can(ctx, "appointments", "view")) throw new Error("forbidden");
  return availability({
    branchId: input.branchId,
    from: date.parse(input.from),
    days: Math.min(31, Math.max(1, input.days)),
    durationMinutes: Math.min(960, Math.max(5, Math.round(input.durationMinutes))),
    staffId: input.staffId || null,
    roomId: input.roomId || null,
    excludeAppointmentId: input.excludeAppointmentId,
    staffBooking: true,
  });
}

export async function searchPatients(q: string) {
  const ctx = await requireStaff();
  if (!can(ctx, "patients", "view")) return [];
  const term = q.replace(/[,()*%\\"']/g, " ").trim();
  if (term.length < 2) return [];
  const digits = term.replace(/\D/g, "");
  const filters = [`full_name.ilike.%${term}%`, `code.ilike.%${term}%`];
  if (digits.length >= 4) filters.push(`phone.ilike.%${digits.slice(-10)}%`);
  const supabase = await createClient();
  const { data } = await supabase
    .from("patients")
    .select("id, code, full_name, phone")
    .eq("is_active", true)
    .or(filters.join(","))
    .order("full_name")
    .limit(8);
  return (data ?? []).map((p) => ({ id: p.id, code: p.code, name: p.full_name, phone: p.phone }));
}

export async function quickRegisterPatient(input: { branchId: string; name: string; phone: string; gender?: string }) {
  const ctx = await branchOf(input.branchId);
  if (!can(ctx, "patients", "create")) return { error: "You don't have permission to register patients." };
  const name = input.name.trim();
  const phone = normalizeIndianPhone(input.phone);
  if (name.length < 2) return { error: "Enter the patient's name." };
  if (!phone) return { error: "Enter a valid 10-digit mobile number." };
  const gender = ["female", "male", "other", "undisclosed"].includes(input.gender ?? "") ? input.gender! : null;

  const supabase = await createClient();
  // Not read back in the same statement (RETURNING is checked before the branch-link trigger has run).
  const id = uuidv7();
  const { error } = await supabase
    .from("patients")
    .insert({ id, business_id: ctx.staff.businessId, registered_branch_id: input.branchId, full_name: name, phone, gender, source: "Walk-in" });
  if (error?.code === "23505") {
    const { data: existing } = await supabase.from("patients").select("id, code, full_name, phone").eq("phone", phone).maybeSingle();
    if (existing) return { patient: { id: existing.id, code: existing.code, name: existing.full_name, phone: existing.phone }, existing: true };
    // Registered at a branch this person doesn't work at: say where, never show the patient.
    const { data: other } = await supabase.rpc("patient_phone_conflicts", { p_phones: [phone] });
    return { error: `This mobile number is already registered at ${other?.[0]?.branch_name ?? "another branch"}. Ask a super admin to share the patient with your branch.` };
  }
  if (error) return { error: "Couldn't register the patient." };
  const { data } = await supabase.from("patients").select("id, code, full_name, phone").eq("id", id).maybeSingle();
  if (!data) return { error: "Couldn't register the patient." };
  revalidatePath("/patients");
  return { patient: { id: data.id, code: data.code, name: data.full_name, phone: data.phone } };
}

// ───────── Booking ─────────

const bookingSchema = z
  .object({
    branchId: uuid,
    patientId: uuid.nullable(),
    guestName: z.string().trim().max(120).nullable(),
    guestPhone: z.string().nullable(),
    serviceIds: z.array(uuid).max(10),
    type: z.enum(["consultation", "counselling", "procedure", "follow_up"]),
    status: z.enum(["draft", "tentative", "scheduled", "confirmed"]),
    date,
    startMinutes: z.number().int().min(0).max(24 * 60 - 5),
    durationMinutes: z.number().int().min(5).max(960),
    staffId: uuid.nullable(),
    roomId: uuid.nullable(),
    notes: z.string().trim().max(1000).nullable(),
    source: z.enum(["staff", "phone", "whatsapp", "walk_in", "website"]),
    manual: z.boolean(),
    packageSessionId: uuid.nullable().optional(),
    billNow: z.boolean().optional(),
    /** Procedure-only booking: hand the chosen person a task with the service's usual products. */
    procedureTask: z.boolean().optional(),
  })
  .refine((v) => v.patientId || (v.guestName && v.guestPhone && (v.status === "tentative" || v.status === "draft")), {
    message: "Choose a patient. Enquiry holds without a registered patient must be tentative.",
  });

export type BookingInput = z.infer<typeof bookingSchema>;

/** Books once, even if the request arrives twice (see lib/once.ts). */
export async function bookAppointment(raw: BookingInput & { submitKey?: string }): Promise<{ error?: string }> {
  const { submitKey, ...input } = raw;
  return once("appointment.book", submitKey, input, () => saveBooking(input));
}

async function saveBooking(input: BookingInput): Promise<{ error?: string }> {
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the booking details." };
  const v = parsed.data;
  const ctx = await branchOf(v.branchId);
  if (!can(ctx, "appointments", "create")) return { error: "You don't have permission to book appointments." };

  const guestPhone = v.guestPhone ? normalizeIndianPhone(v.guestPhone) : null;
  if (!v.patientId && !guestPhone) return { error: "Enter a valid mobile number for the enquiry." };

  // Re-check the slot on the server: someone else may have taken it since the page loaded.
  const { timezone, days } = await availability({
    branchId: v.branchId,
    from: v.date,
    days: 1,
    durationMinutes: v.durationMinutes,
    staffId: v.staffId,
    roomId: v.roomId,
    staffBooking: true,
  });
  const slot = days[0]?.slots.find((s) => s.start === v.startMinutes);
  const manualAllowed = v.manual && can(ctx, "appointments", "manual_slot");
  if (v.status !== "draft" && !manualAllowed && slot?.status !== "open") {
    return { error: slot?.status === "full" ? "That time just filled up. Pick another slot." : "That time isn't bookable. Pick a slot from the list." };
  }

  const supabase = await createClient();
  const services = v.serviceIds.length
    ? ((await supabase.from("services").select("id, duration_minutes").in("id", v.serviceIds)).data ?? [])
    : [];

  const startsAt = zonedToUtcIso(v.date, v.startMinutes, timezone);
  const endsAt = new Date(new Date(startsAt).getTime() + v.durationMinutes * 60_000).toISOString();
  const args = {
    p_branch_id: v.branchId,
    p_patient_id: v.patientId,
    p_guest_name: v.patientId ? null : v.guestName,
    p_guest_phone: v.patientId ? null : guestPhone,
    p_type: v.type,
    p_status: v.status,
    p_starts_at: startsAt,
    p_ends_at: endsAt,
    p_staff_id: v.staffId,
    p_room_id: v.roomId,
    p_notes: v.notes,
    p_source: v.source,
    p_services: services.map((s) => ({ service_id: s.id, duration_minutes: s.duration_minutes })),
  };
  // Generated RPC types mark every argument non-null; SQL accepts nulls for the optional ones.
  const { data: id, error } = await supabase.rpc("book_appointment", args as unknown as Parameters<typeof supabase.rpc<"book_appointment">>[1]);
  if (error || !id) return { error: friendly(error, "Couldn't book the appointment. Please try again.") };

  // Procedure-only booking: same hand-off as a doctor's order (task for the person doing it, consent reminder).
  if (v.procedureTask && v.type === "procedure" && v.staffId && v.patientId) {
    const { data: pt } = await supabase.from("patients").select("full_name").eq("id", v.patientId).maybeSingle();
    await handOffProcedure(supabase, {
      businessId: ctx.staff.businessId,
      branchId: v.branchId,
      patientId: v.patientId,
      patientName: pt?.full_name ?? "patient",
      appointmentId: id,
      serviceIds: v.serviceIds,
      staffId: v.staffId,
      startsAt,
      instructions: v.notes ?? "",
    });
  }

  // Booking a package session: link it so the session follows the appointment's status.
  let linkNote = "";
  if (v.packageSessionId && v.patientId) {
    const { error: linkError } = await supabase.rpc("link_session_appointment", { p_session: v.packageSessionId, p_appointment: id });
    linkNote = linkError ? "&session=unlinked" : "&session=linked";
    if (v.patientId) revalidatePath(`/patients/${v.patientId}`);
  }
  revalidatePath("/appointments");
  if (v.billNow && v.patientId && can(ctx, "billing", "create")) redirect(`/billing/new?appointment=${id}`);
  redirect(`/appointments/${id}?booked=1${linkNote}`);
}

// ───────── Lifecycle ─────────

const STATUS_ACTIONS = ["confirmed", "scheduled", "checked_in", "engaged", "completed", "no_show", "cancelled"] as const;

export async function changeStatus(appointmentId: string, to: (typeof STATUS_ACTIONS)[number], reason?: string): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "appointments", "edit")) return { error: "You don't have permission to update appointments." };
  if (!STATUS_ACTIONS.includes(to)) return { error: "Unknown status." };
  if (to === "cancelled" && !reason?.trim()) return { error: "Give a reason for cancelling." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("appointments")
    .update({ status: to, ...(to === "cancelled" ? { cancellation_reason: reason!.trim().slice(0, 300) } : {}) })
    .eq("id", uuid.parse(appointmentId));
  if (error) return { error: friendly(error, "Couldn't update the appointment.") };
  revalidatePath(`/appointments/${appointmentId}`);
  revalidatePath("/appointments");
  return {};
}

export async function rescheduleAppointment(input: {
  appointmentId: string;
  date: string;
  startMinutes: number;
  staffId: string | null;
  roomId: string | null;
  manual: boolean;
}): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "appointments", "edit")) return { error: "You don't have permission to reschedule." };
  const supabase = await createClient();
  const { data: appt } = await supabase.from("appointments").select("id, branch_id, starts_at, ends_at").eq("id", uuid.parse(input.appointmentId)).maybeSingle();
  if (!appt) return { error: "Appointment not found." };

  const duration = Math.round((new Date(appt.ends_at).getTime() - new Date(appt.starts_at).getTime()) / 60_000);
  const { timezone, days } = await availability({
    branchId: appt.branch_id,
    from: date.parse(input.date),
    days: 1,
    durationMinutes: duration,
    staffId: input.staffId,
    roomId: input.roomId,
    excludeAppointmentId: appt.id,
    staffBooking: true,
  });
  const slot = days[0]?.slots.find((s) => s.start === input.startMinutes);
  if (!(input.manual && can(ctx, "appointments", "manual_slot")) && slot?.status !== "open") {
    return { error: "That time isn't available. Pick another slot." };
  }
  const startsAt = zonedToUtcIso(input.date, input.startMinutes, timezone);
  const { error } = await supabase
    .from("appointments")
    .update({
      starts_at: startsAt,
      ends_at: new Date(new Date(startsAt).getTime() + duration * 60_000).toISOString(),
      staff_id: input.staffId,
      room_id: input.roomId,
    })
    .eq("id", appt.id);
  if (error) return { error: friendly(error, "Couldn't reschedule.") };
  revalidatePath(`/appointments/${appt.id}`);
  revalidatePath("/appointments");
  return {};
}

export async function approveAppointment(appointmentId: string) {
  const ctx = await requireStaff();
  if (!can(ctx, "appointments", "approve")) return;
  const supabase = await createClient();
  await supabase.from("appointments").update({ needs_approval: false }).eq("id", uuid.parse(appointmentId));
  revalidatePath(`/appointments/${appointmentId}`);
  revalidatePath("/appointments");
}

export async function linkGuestToPatient(appointmentId: string, patientId: string): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "appointments", "edit")) return { error: "You don't have permission." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("appointments")
    .update({ patient_id: uuid.parse(patientId), guest_name: null, guest_phone: null })
    .eq("id", uuid.parse(appointmentId));
  if (error) return { error: "Couldn't link the patient." };
  revalidatePath(`/appointments/${appointmentId}`);
  return {};
}

/** A link the patient opens (no sign-in) to move or cancel this visit; valid until the visit starts. */
export async function createSelfRescheduleLink(appointmentId: string): Promise<{ url?: string; error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "appointments", "edit")) return { error: "You don't have permission." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_appointment_link", { p_appointment: uuid.parse(appointmentId) });
  if (error || !data) return { error: error?.message?.replace(/^ERROR:\s*/i, "") ?? "Couldn't create the link." };
  const { appUrl } = await import("@/lib/site");
  return { url: `${await appUrl()}/r/${data}` };
}
