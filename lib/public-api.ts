import "server-only";
import { availability, getBookingSettings, type Db } from "@/lib/scheduling";

/**
 * Website rule (same as the site's old email-based flow): at most `booking.slot_capacity` (2)
 * consultations/follow-ups per slot per clinic. Procedures in the OT don't block consultation slots.
 */
export async function websiteAvailability(db: Db, branchId: string, date: string, durationMinutes: number) {
  const settings = await getBookingSettings(db);
  return availability(
    { branchId, from: date, days: 1, durationMinutes, branchCapacity: settings.slotCapacity, countTypes: ["consultation", "follow_up"] },
    db,
  );
}

/**
 * Server-to-server API used by the Madhaav website (madhaavaaesthetic.com) to read availability
 * and create bookings. Callers send `Authorization: Bearer <WEBSITE_API_KEY>`; the key lives only
 * in the two servers' secret stores, never in a browser.
 */

export function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/** Constant-time comparison so the key can't be guessed byte by byte from response timing. */
function safeEqual(a: string, b: string) {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export function authorized(request: Request) {
  const key = process.env.WEBSITE_API_KEY;
  if (!key || key.length < 32) return false; // integration disabled until a strong key is configured
  const header = request.headers.get("authorization") ?? "";
  return header.startsWith("Bearer ") && safeEqual(header.slice(7), key);
}

/** Website clinic slugs → MAYUR branch codes. New Delhi patients are seen at Bhiwadi. */
const CLINIC_TO_BRANCH: Record<string, string> = { berhampur: "BAM", thane: "TNA", bhiwadi: "BHW", "new-delhi": "BHW" };

export async function resolveBranch(db: Db, clinic: string) {
  const code = CLINIC_TO_BRANCH[clinic.toLowerCase()] ?? clinic.toUpperCase();
  if (!/^[A-Z0-9]{2,6}$/.test(code)) return null;
  const { data } = await db.from("branches").select("id, code, name, business_id, timezone").eq("code", code).eq("is_active", true).maybeSingle();
  return data;
}

/** The website submits a treatment *name* (MAYUR imported the same names) or a generic consultation label. */
export async function resolveService(db: Db, businessId: string, treatment: string | undefined) {
  const { data: consult } = await db.from("services").select("id, name, duration_minutes").eq("business_id", businessId).eq("code", "CONSULT").maybeSingle();
  const interest = treatment?.trim() ? treatment.trim().slice(0, 120) : null;
  const matched = interest
    ? (await db.from("services").select("id, name").eq("business_id", businessId).eq("is_active", true).ilike("name", interest).maybeSingle()).data
    : null;
  return { consult, interest, matched };
}
