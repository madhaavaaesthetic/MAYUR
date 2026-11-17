import { z } from "zod";
import { authorized, json, resolveBranch, resolveService, websiteAvailability } from "@/lib/public-api";
import { createAdminClient } from "@/lib/supabase/admin";
import { timeToMinutes, zonedToUtcIso } from "@/lib/time";
import { normalizeIndianPhone } from "@/lib/utils";

export const dynamic = "force-dynamic";

const schema = z.object({
  clinic: z.string().min(2).max(40),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  name: z.string().trim().min(2).max(80),
  phone: z.string().max(20),
  email: z.string().trim().toLowerCase().email().max(254).optional(),
  treatment: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(1000).optional(),
  firstVisit: z.boolean().optional(),
  externalRef: z.string().trim().max(40).optional(),
});

/**
 * POST /api/public/v1/bookings  (server-to-server from the website)
 * Books a 30-minute consultation as "scheduled" (front desk confirms), matching the patient by mobile
 * or registering them. 201 → { appointmentId, patientCode, newPatient }; 409 → slot taken.
 */
export async function POST(request: Request) {
  if (!authorized(request)) return json({ error: "Unauthorized" }, 401);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return json({ error: parsed.error.issues[0]?.message ?? "Invalid booking" }, 422);
  const b = parsed.data;
  const phone = normalizeIndianPhone(b.phone);
  if (!phone) return json({ error: "Invalid mobile number" }, 422);

  const db = createAdminClient();
  const branch = await resolveBranch(db, b.clinic);
  if (!branch) return json({ error: "Unknown clinic" }, 404);
  const { consult, interest, matched } = await resolveService(db, branch.business_id, b.treatment);
  const duration = consult?.duration_minutes ?? 30;

  // Authoritative slot check: the website's list may be a few seconds old.
  const start = timeToMinutes(b.time);
  const { days } = await websiteAvailability(db, branch.id, b.date, duration);
  const slot = days[0]?.slots.find((s) => s.start === start);
  if (slot?.status !== "open") return json({ error: "Slot not available", slotTaken: slot?.status === "full" }, 409);

  // Match the patient by mobile within this business, or register them.
  let newPatient = false;
  let patient = (await db.from("patients").select("id, code, full_name").eq("business_id", branch.business_id).eq("phone", phone).maybeSingle()).data;
  if (!patient) {
    const { data, error } = await db
      .from("patients")
      .insert({
        business_id: branch.business_id,
        registered_branch_id: branch.id,
        full_name: b.name,
        phone,
        email: b.email ?? null,
        source: "Website",
        notes: b.firstVisit ? "First visit (from website booking)" : null,
      })
      .select("id, code, full_name")
      .single();
    if (error?.code === "23505") {
      patient = (await db.from("patients").select("id, code, full_name").eq("business_id", branch.business_id).eq("phone", phone).maybeSingle()).data;
    } else if (error || !data) {
      return json({ error: "Could not register the patient" }, 500);
    } else {
      patient = data;
      newPatient = true;
    }
  }
  if (!patient) return json({ error: "Could not register the patient" }, 500);

  const noteLines = [
    "Booked on the website.",
    interest ? `Interested in: ${matched?.name ?? interest}` : null,
    b.firstVisit ? "First visit." : null,
    !newPatient && patient.full_name.toLowerCase() !== b.name.toLowerCase() ? `Name given on website: ${b.name}` : null,
    b.notes ? `Patient note: ${b.notes}` : null,
    b.externalRef ? `Website ref: ${b.externalRef}` : null,
  ].filter(Boolean);

  const startsAt = zonedToUtcIso(b.date, start, branch.timezone);
  const endsAt = new Date(new Date(startsAt).getTime() + duration * 60_000).toISOString();
  // A website booking is a consultation; the treatment of interest goes in the notes for the doctor.
  const services = consult ? [{ service_id: consult.id, duration_minutes: consult.duration_minutes }] : [];

  const args = {
    p_branch_id: branch.id,
    p_patient_id: patient.id,
    p_guest_name: null,
    p_guest_phone: null,
    p_type: "consultation",
    p_status: "scheduled",
    p_starts_at: startsAt,
    p_ends_at: endsAt,
    p_staff_id: null,
    p_room_id: null,
    p_notes: noteLines.join("\n"),
    p_source: "website",
    p_services: services,
  };
  const { data: appointmentId, error } = await db.rpc("book_appointment", args as unknown as Parameters<typeof db.rpc<"book_appointment">>[1]);
  if (error || !appointmentId) return json({ error: "Could not create the appointment" }, 500);

  // The booking reference (MA-<BRANCH>-<DDMMYY>-<serial>) is what the website shows the patient; staff search the same value.
  const { data: created } = await db.from("appointments").select("ref").eq("id", appointmentId).single();
  return json({ ref: created?.ref ?? null, appointmentId, patientCode: patient.code, newPatient, branch: branch.code }, 201);
}
