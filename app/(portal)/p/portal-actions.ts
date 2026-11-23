"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createPaymentLink, razorpayConfigured, RazorpayError } from "@/lib/integrations/razorpay";
import { currentPatient, hoursUntil, portalSettings } from "@/lib/portal";
import { availability, getBookingSettings } from "@/lib/scheduling";
import { reviewSettings } from "@/lib/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { zonedToUtcIso } from "@/lib/time";
import { moveAppointment } from "@/lib/portal-booking";

type Result = { error?: string; ok?: string; url?: string; id?: string; reviewUrl?: string | null; discount?: number };
const uuid = z.string().uuid();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const SIGNED_OUT: Result = { error: "Please sign in again." };
const dbError = (e: { message?: string } | null, fallback: string) => {
  const m = e?.message?.replace(/^ERROR:\s*/i, "") ?? "";
  return m && !/violates|duplicate key|permission denied|syntax/i.test(m) ? m : fallback;
};
async function origin() {
  const h = await headers();
  return `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

// ───────────── Profile, requests, notifications ─────────────

export async function switchProfile(patientId: string): Promise<Result> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  const { error } = await me.supabase.rpc("portal_switch_profile", { p_patient: uuid.parse(patientId) });
  if (error) return { error: dbError(error, "Couldn't open that profile.") };
  revalidatePath("/p", "layout");
  return {};
}

export async function sendRequest(kind: "family" | "profile" | "callback" | "other", text: string): Promise<Result> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  const { error } = await me.supabase.rpc("portal_request", { p_kind: kind, p_text: text.slice(0, 1000) });
  return error ? { error: dbError(error, "Couldn't send your request.") } : { ok: "Sent. The clinic will contact you." };
}

export async function markAllRead(): Promise<Result> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  await me.supabase.from("patient_notifications").update({ read_at: new Date().toISOString() }).is("read_at", null).eq("patient_id", me.patientId);
  revalidatePath("/p", "layout");
  return {};
}

// ───────────── Booking ─────────────

const bookInput = z.object({ branchId: uuid, serviceId: uuid, staffId: uuid.nullable(), date: day, start: z.number().int().min(0).max(1439), note: z.string().max(500) });

/** Books a visit in a slot that is still open; status "scheduled" (front desk confirms, or an advance confirms it). */
export async function bookVisit(raw: z.infer<typeof bookInput>): Promise<Result> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  const parsed = bookInput.safeParse(raw);
  if (!parsed.success) return { error: "Choose a time." };
  const b = parsed.data;
  const db = createAdminClient();
  const [{ data: branch }, { data: svc }, { data: price }] = await Promise.all([
    db.from("branches").select("id, business_id, timezone, is_active").eq("id", b.branchId).maybeSingle(),
    db.from("services").select("id, code, name, duration_minutes, portal_bookable, is_active, business_id").eq("id", b.serviceId).maybeSingle(),
    db.from("service_branch_prices").select("price_paise, is_available").eq("service_id", b.serviceId).eq("branch_id", b.branchId).maybeSingle(),
  ]);
  if (!branch?.is_active || branch.business_id !== me.patient.business_id) return { error: "Choose a clinic." };
  if (!svc?.is_active || !svc.portal_bookable || svc.business_id !== me.patient.business_id || price?.is_available === false) return { error: "This service can't be booked online. Please call the clinic." };

  // At most 3 upcoming online bookings per patient.
  const { count } = await db.from("appointments").select("id", { count: "exact", head: true }).eq("patient_id", me.patientId).eq("source", "portal").in("status", ["scheduled", "confirmed"]).gte("starts_at", new Date().toISOString());
  if ((count ?? 0) >= 3) return { error: "You already have 3 upcoming online bookings. Please call the clinic to book more." };

  const settings = await getBookingSettings(db);
  const isConsult = svc.code === "CONSULT";
  const { timezone, days } = await availability(
    { branchId: b.branchId, from: b.date, days: 1, durationMinutes: svc.duration_minutes, staffId: b.staffId, ...(isConsult ? { branchCapacity: settings.slotCapacity, countTypes: ["consultation", "follow_up"] } : {}) },
    db,
  );
  if (days[0]?.slots.find((s) => s.start === b.start)?.status !== "open") return { error: "That time was just taken. Please pick another." };

  const startsAt = zonedToUtcIso(b.date, b.start, timezone);
  const { data: apptId, error } = await db.rpc("book_appointment", {
    p_branch_id: b.branchId,
    p_patient_id: me.patientId,
    p_guest_name: null as unknown as string,
    p_guest_phone: null as unknown as string,
    p_type: isConsult ? "consultation" : "procedure",
    p_status: "scheduled",
    p_starts_at: startsAt,
    p_ends_at: new Date(new Date(startsAt).getTime() + svc.duration_minutes * 60_000).toISOString(),
    p_staff_id: b.staffId as unknown as string,
    p_room_id: null as unknown as string,
    p_notes: ["Booked in the patient portal.", b.note.trim() ? `Patient note: ${b.note.trim()}` : null].filter(Boolean).join("\n"),
    p_source: "portal",
    p_services: [{ service_id: svc.id, duration_minutes: svc.duration_minutes }],
  });
  if (error || !apptId) return { error: dbError(error, "Couldn't book. Please try again or call the clinic.") };
  revalidatePath("/p", "layout");

  // Optional advance (settings → portal.advance_paise): paid online, held in the wallet, confirms the booking.
  const { advancePaise } = await portalSettings(me.patient.business_id);
  if (advancePaise >= 100 && razorpayConfigured()) {
    try {
      const link = await createPaymentLink({
        amountPaise: advancePaise,
        referenceId: `ADV-${String(apptId).slice(-12)}`,
        description: `Advance for your ${svc.name} booking`,
        customer: { name: me.patient.full_name, contact: me.patient.phone, email: me.patient.email },
        notes: { appointment_id: String(apptId), patient_code: me.patient.code, source: "portal-booking" },
        expireBySeconds: Math.floor(Date.now() / 1000) + 24 * 3600,
        callbackUrl: `${await origin()}/p/visits?booked=${apptId}`,
      });
      await db.from("payment_links").insert({
        business_id: me.patient.business_id,
        branch_id: b.branchId,
        patient_id: me.patientId,
        appointment_id: String(apptId),
        rzp_link_id: link.id,
        reference_id: link.reference_id,
        short_url: link.short_url,
        amount_paise: advancePaise,
      });
      return { id: String(apptId), url: link.short_url };
    } catch {
      // The booking stands; the advance can be paid at the clinic.
    }
  }
  return { id: String(apptId) };
}

/** Own upcoming visit, still movable under the clinic's notice rule. */
async function ownVisit(id: string, minHoursKey: "rescheduleMinHours" | "cancelMinHours") {
  const me = await currentPatient();
  if (!me) return { error: SIGNED_OUT.error! };
  // RLS: the patient can only read their own appointments.
  const { data: a } = await me.supabase.from("appointments").select("id, branch_id, staff_id, starts_at, ends_at, status, patient_id").eq("id", uuid.parse(id)).maybeSingle();
  if (!a || a.patient_id !== me.patientId) return { error: "Visit not found." };
  if (!["scheduled", "confirmed"].includes(a.status)) return { error: "This visit can't be changed online." };
  const s = await portalSettings(me.patient.business_id);
  if (hoursUntil(a.starts_at) < s[minHoursKey]) return { error: `Changes are possible up to ${s[minHoursKey]} hours before the visit. Please call the clinic.` };
  return { me, a };
}

export async function rescheduleVisit(id: string, date: string, start: number): Promise<Result> {
  const r = await ownVisit(id, "rescheduleMinHours");
  if ("error" in r) return { error: r.error };
  return moveAppointment(r.a, date, start);
}

export async function cancelVisit(id: string): Promise<Result> {
  const r = await ownVisit(id, "cancelMinHours");
  if ("error" in r) return { error: r.error };
  const { error } = await createAdminClient().from("appointments").update({ status: "cancelled", cancellation_reason: "Cancelled by the patient online" }).eq("id", r.a.id);
  if (error) return { error: dbError(error, "Couldn't cancel. Please call the clinic.") };
  revalidatePath("/p", "layout");
  return { ok: "Your visit is cancelled." };
}

const rateInput = z.object({ appointmentId: uuid, rating: z.number().int().min(1).max(5), wouldRecommend: z.boolean().nullable(), comments: z.string().max(1000) });

/** Post-visit feedback from the portal; a high score returns the clinic's Google review link. */
export async function rateVisit(raw: z.infer<typeof rateInput>): Promise<Result> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  const parsed = rateInput.safeParse(raw);
  if (!parsed.success) return { error: "Choose a rating." };
  const v = parsed.data;
  const { data: a } = await me.supabase.from("appointments").select("id, branch_id, business_id, status").eq("id", v.appointmentId).maybeSingle();
  if (!a || a.status !== "completed") return { error: "You can rate a visit once it is completed." };
  const { error } = await me.supabase.from("patient_feedback").insert({
    business_id: a.business_id,
    branch_id: a.branch_id,
    patient_id: me.patientId,
    appointment_id: a.id,
    rating: v.rating,
    would_recommend: v.wouldRecommend,
    comments: v.comments.trim() || null,
    source: "portal",
  });
  if (error) return { error: error.code === "23505" ? "Thanks, you have already rated this visit." : "Couldn't save your feedback." };
  revalidatePath("/p", "layout");
  const review = await reviewSettings(a.branch_id);
  return { ok: "Thank you for your feedback!", reviewUrl: review.url && v.rating >= review.minRating ? review.url : null };
}

// ───────────── Shop ─────────────

type CartItem = { product_id: string; qty: number };
async function cart(me: NonNullable<Awaited<ReturnType<typeof currentPatient>>>) {
  const { data } = await me.supabase.from("shop_carts").select("items, favorites").eq("patient_id", me.patientId).maybeSingle();
  return { items: ((data?.items ?? []) as CartItem[]).filter((i) => i && i.product_id), favorites: (data?.favorites ?? []) as string[], exists: !!data };
}
async function saveCart(me: NonNullable<Awaited<ReturnType<typeof currentPatient>>>, items: CartItem[], favorites: string[], exists: boolean) {
  const row = { items, favorites, updated_at: new Date().toISOString() };
  const { error } = exists
    ? await me.supabase.from("shop_carts").update(row).eq("patient_id", me.patientId)
    : await me.supabase.from("shop_carts").insert({ patient_id: me.patientId, ...row });
  return error;
}

export async function setCartQty(productId: string, qty: number): Promise<Result> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  const id = uuid.parse(productId);
  const q = Math.max(0, Math.min(20, Math.round(qty)));
  const c = await cart(me);
  const items = c.items.filter((i) => i.product_id !== id);
  if (q > 0) items.push({ product_id: id, qty: q });
  if (items.length > 30) return { error: "Your cart is full." };
  const error = await saveCart(me, items, c.favorites, c.exists);
  if (error) return { error: "Couldn't update your cart." };
  revalidatePath("/p/shop", "layout");
  return { ok: q > 0 ? "Added to cart." : "Removed." };
}

export async function toggleFavorite(productId: string): Promise<Result> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  const id = uuid.parse(productId);
  const c = await cart(me);
  const favorites = c.favorites.includes(id) ? c.favorites.filter((x) => x !== id) : [...c.favorites, id].slice(-200);
  const error = await saveCart(me, c.items, favorites, c.exists);
  if (error) return { error: "Couldn't save." };
  revalidatePath("/p/shop", "layout");
  return {};
}

export async function notifyMe(productId: string, branchId: string): Promise<Result> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  const { error } = await me.supabase.from("shop_notify_requests").insert({ patient_id: me.patientId, product_id: uuid.parse(productId), branch_id: uuid.parse(branchId) });
  if (error && error.code !== "23505") return { error: "Couldn't save." };
  return { ok: "We'll tell you when it's back in stock." };
}

export async function checkPromo(code: string): Promise<Result> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  const { data, error } = await me.supabase.rpc("portal_check_promo", { p_code: code.slice(0, 20) });
  if (error) return { error: dbError(error, "That code isn't valid.") };
  return { ok: "Code applied.", discount: Number((data as { discount_paise: number }).discount_paise) };
}

async function orderPaymentLink(me: NonNullable<Awaited<ReturnType<typeof currentPatient>>>, orderId: string): Promise<Result> {
  const db = createAdminClient();
  const { data: o } = await me.supabase.from("shop_orders").select("id, number, branch_id, total_paise, status, pay_mode, patient_id").eq("id", orderId).maybeSingle();
  if (!o || o.patient_id !== me.patientId) return { error: "Order not found." };
  if (o.status !== "placed" || o.pay_mode !== "online") return { error: "This order doesn't need payment." };
  if (!razorpayConfigured()) return { error: "Online payment is coming soon. Please pay when you collect the order." };
  const { data: open } = await db.from("payment_links").select("short_url").eq("shop_order_id", o.id).eq("status", "created").gte("created_at", new Date(Date.now() - 20 * 3600_000).toISOString()).maybeSingle();
  if (open) return { url: open.short_url, id: o.id };
  try {
    const link = await createPaymentLink({
      amountPaise: o.total_paise,
      referenceId: `${o.number}-${Date.now().toString(36)}`.replace(/\//g, "-"),
      description: `Shop order ${o.number}`,
      customer: { name: me.patient.full_name, contact: me.patient.phone, email: me.patient.email },
      notes: { shop_order_id: o.id, patient_code: me.patient.code, source: "portal-shop" },
      expireBySeconds: Math.floor(Date.now() / 1000) + 24 * 3600,
      callbackUrl: `${await origin()}/p/shop/orders?paid=${o.id}`,
    });
    const { error } = await db.from("payment_links").insert({
      business_id: me.patient.business_id,
      branch_id: o.branch_id,
      patient_id: me.patientId,
      shop_order_id: o.id,
      rzp_link_id: link.id,
      reference_id: link.reference_id,
      short_url: link.short_url,
      amount_paise: o.total_paise,
    });
    if (error) return { error: "Couldn't start the payment. Please try again." };
    return { url: link.short_url, id: o.id };
  } catch (e) {
    return { error: e instanceof RazorpayError ? e.message : "Couldn't start the payment. Please try again." };
  }
}

export async function placeOrder(branchId: string, promo: string, payMode: "online" | "at_pickup", notes: string): Promise<Result> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  if (payMode === "online" && !razorpayConfigured()) return { error: "Online payment is coming soon. Choose “Pay when I collect”." };
  const { data: id, error } = await me.supabase.rpc("portal_place_order", { p_branch: uuid.parse(branchId), p_promo: promo.trim(), p_pay_mode: payMode, p_notes: notes.slice(0, 500) });
  if (error || !id) return { error: dbError(error, "Couldn't place the order.") };
  revalidatePath("/p/shop", "layout");
  if (payMode === "online") {
    const pay = await orderPaymentLink(me, String(id));
    return pay.url ? pay : { id: String(id), error: pay.error ?? "Order placed. Pay from My orders." };
  }
  return { id: String(id), ok: "Order placed. We'll tell you when it's ready to collect." };
}

export async function payOrder(orderId: string): Promise<Result> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  return orderPaymentLink(me, uuid.parse(orderId));
}

export async function cancelOrder(orderId: string): Promise<Result> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  const { error } = await me.supabase.rpc("portal_cancel_order", { p_order: uuid.parse(orderId) });
  if (error) return { error: dbError(error, "Couldn't cancel the order.") };
  revalidatePath("/p/shop", "layout");
  return { ok: "Order cancelled." };
}

/** DPDP: a correction or deletion request; super admins are alerted and answer through the portal notifications. */
export async function requestMyData(kind: "correction" | "erasure", notes: string): Promise<Result> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  if (notes.trim().length < 5) return { error: "Tell us briefly what you want corrected or deleted." };
  const { count } = await me.supabase.from("data_requests").select("id", { count: "exact", head: true }).eq("patient_id", me.patientId).eq("status", "pending");
  if ((count ?? 0) >= 2) return { error: "You already have requests waiting. The clinic will contact you." };
  const { error } = await me.supabase.from("data_requests").insert({ patient_id: me.patientId, kind, status: "pending", notes: notes.trim().slice(0, 1000) });
  if (error) return { error: "Couldn't send your request." };
  revalidatePath("/p/me");
  return { ok: "Request sent. The clinic will respond within 30 days." };
}

// ───────────── Health details (self-declared; reception reviews before the visit) ─────────────

export async function saveMyHealth(raw: Record<string, string>): Promise<Result & { fieldErrors?: Record<string, string> }> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  const { healthSchema, healthErrors, healthRow, zodErrors } = await import("@/lib/portal-health");
  const values = Object.fromEntries(Object.entries(raw ?? {}).map(([k, v]) => [k, typeof v === "string" ? v.slice(0, 1200) : ""]));
  const admin = createAdminClient();
  const { data: p } = await admin.from("patients").select("gender").eq("id", me.patientId).single();
  // Gender is part of the identity record (changed by reception); use the stored one when it's set.
  if (p?.gender) values.gender = p.gender;
  const parsed = healthSchema.safeParse(values);
  const mh = healthErrors(values);
  if (!parsed.success || Object.keys(mh).length) return { fieldErrors: { ...mh, ...(parsed.success ? {} : zodErrors(parsed.error)) } };
  const { error } = await admin
    .from("patients")
    .update({
      medical_history: healthRow(parsed.data),
      ...(p?.gender ? {} : { gender: parsed.data.gender }),
      medical_history_declared_at: new Date().toISOString(),
      medical_history_declared_by: null,
      medical_history_reviewed_at: null,
      medical_history_reviewed_by: null,
    })
    .eq("id", me.patientId);
  if (error) return { error: "Couldn't save your health details. Please try again." };
  revalidatePath("/p", "layout");
  return { ok: "Saved. The clinic will go over this with you at your visit." };
}

// ───────────── Consent forms signed on the patient's own phone ─────────────

const signInput = z.object({
  documentId: uuid,
  signerName: z.string().trim().min(2, "Type your full name.").max(120),
  signerRelation: z.enum(["parent", "guardian", "spouse", "other"]).optional(),
  agree: z.literal(true, { message: "Tick that you have read and understood the form." }),
  // The pad keeps at most 60 strokes of ~1500 points each; anything bigger did not come from it.
  strokes: z.array(z.array(z.number().min(0).max(1)).max(3200)).min(1, "Please sign in the box.").max(60),
});

export async function signMyConsent(raw: z.infer<typeof signInput>): Promise<Result> {
  const me = await currentPatient();
  if (!me) return SIGNED_OUT;
  const parsed = signInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const v = parsed.data;
  const { pendingConsents } = await import("@/lib/portal-consents");
  const pending = (await pendingConsents(me.patientId, me.patient.business_id)).find((d) => d.id === v.documentId);
  if (!pending) return { error: "This form is already signed or no longer needed. Reload the page." };
  const forOther = me.selfId !== me.patientId;
  if (forOther && !v.signerRelation) return { error: "Choose how you are related to the patient." };
  const h = await headers();
  const { hashIp } = await import("@/lib/auth/portal");
  const { error } = await createAdminClient()
    .from("consent_acceptances")
    .insert({
      business_id: me.patient.business_id,
      branch_id: pending.appointment?.branch_id ?? me.patient.registered_branch_id,
      patient_id: me.patientId,
      consent_document_id: pending.id,
      method: "signature",
      evidence: {
        strokes: v.strokes.map((s) => s.map((n) => Math.round(n * 10000) / 10000)),
        via: "patient_portal",
        signed_by_patient_id: me.selfId,
        ip_hash: await hashIp(h.get("cf-connecting-ip") ?? null),
        user_agent: (h.get("user-agent") ?? "").slice(0, 160),
        document_version: pending.version,
      },
      signer_name: v.signerName,
      signer_relation: forOther ? v.signerRelation! : "self",
      appointment_id: pending.appointment?.id ?? null,
      captured_by: null,
    });
  if (error) return { error: "Couldn't save your signature. Please try again." };
  revalidatePath("/p", "layout");
  return { ok: "Signed. Thank you." };
}
