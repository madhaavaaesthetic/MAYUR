"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { hashIp, maskPhone, startPortalSession } from "@/lib/auth/portal";
import { OtpServiceError, OTP_LENGTH, sendOtp, validateOtp } from "@/lib/integrations/twofactor";
import { healthErrors, healthRow, signupSchema, zodErrors } from "@/lib/portal-health";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeIndianPhone } from "@/lib/utils";
import { CODE_TTL_MS, JOIN_COOKIE, MAX_ATTEMPTS, pendingJoin, TICKET_TTL_MS } from "./pending";

/**
 * Self-signup for walk-ins and new patients. Flow: mobile → SMS code → details + medical history → account.
 *
 * Proof of the mobile number is a portal_otp_requests row whose SMS code was verified. For a number
 * that isn't registered yet, that verified row (patient_id still empty) is a one-time, 30-minute ticket:
 * the server creates exactly one patient for that number and links the row, so it can't be replayed.
 * The phone always comes from the verified row, never from the form. Numbers that already belong to a
 * patient are simply signed in, so this page can't be used to find out who is registered.
 */

const RESEND_COOLDOWN_MS = 45_000;
// Per number (shared with sign-in), per network, and a clinic-wide ceiling on codes sent to new numbers
// so the SMS budget can't be drained by a script.
const LIMITS = { phonePer15m: 3, phonePerDay: 8, ipPerHour: 6, newNumbersPerHour: 40, newNumbersPerDay: 200 };

export type JoinState = { step: "phone" | "code" | "details"; phone?: string; masked?: string; error?: string; notice?: string };
export type JoinResult = { error?: string; fieldErrors?: Record<string, string> };

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

async function clientIpHash() {
  const h = await headers();
  return hashIp(h.get("cf-connecting-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null);
}

async function count(filter: { phone?: string; ip_hash?: string; newNumbers?: boolean }, sinceMs: number) {
  let q = createAdminClient().from("portal_otp_requests").select("id", { count: "exact", head: true }).gte("created_at", ago(sinceMs));
  if (filter.phone) q = q.eq("phone", filter.phone);
  if (filter.ip_hash) q = q.eq("ip_hash", filter.ip_hash);
  if (filter.newNumbers) q = q.is("patient_id", null).not("verification_id", "is", null);
  const { count: n } = await q;
  return n ?? 0;
}

export async function joinSendCode(prev: JoinState, formData: FormData): Promise<JoinState> {
  // Bots fill every field; people never see this one.
  if (String(formData.get("website") ?? "")) return { step: "phone", error: "Something went wrong. Please try again." };
  // Resend after a reload has no number in the form or state: use the pending request's number.
  const raw = formData.has("phone") ? String(formData.get("phone") ?? "").slice(0, 20) : prev.phone || (await pendingJoin())?.phone || "";
  const phone = normalizeIndianPhone(raw);
  if (!phone) return { step: "phone", phone: raw, error: "Enter your 10-digit mobile number." };

  const admin = createAdminClient();
  const ipHash = await clientIpHash();
  const { data: existing } = await admin.from("patients").select("id").eq("phone", phone).eq("is_active", true).limit(1).maybeSingle();
  const [recent, today, fromIp, newHour, newDay] = await Promise.all([
    count({ phone }, 15 * 60_000),
    count({ phone }, 24 * 60 * 60_000),
    ipHash ? count({ ip_hash: ipHash }, 60 * 60_000) : Promise.resolve(0),
    existing ? Promise.resolve(0) : count({ newNumbers: true }, 60 * 60_000),
    existing ? Promise.resolve(0) : count({ newNumbers: true }, 24 * 60 * 60_000),
  ]);
  if (recent >= LIMITS.phonePer15m || today >= LIMITS.phonePerDay || fromIp >= LIMITS.ipPerHour) {
    return { step: "phone", phone: raw, error: "Too many codes requested. Please wait a few minutes and try again." };
  }
  if (newHour >= LIMITS.newNumbersPerHour || newDay >= LIMITS.newNumbersPerDay) {
    return { step: "phone", phone: raw, error: "Online sign-up is busy right now. Please ask the clinic's reception to register you." };
  }
  const { data: last } = await admin.from("portal_otp_requests").select("created_at").eq("phone", phone).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (last && Date.now() - new Date(last.created_at).getTime() < RESEND_COOLDOWN_MS) {
    return { step: "code", phone: raw, masked: maskPhone(phone), error: "A code was just sent. Please wait a moment before asking for another." };
  }

  let verificationId: string;
  try {
    verificationId = (await sendOtp(phone, "SMS")).verificationId;
  } catch (e) {
    return { step: "phone", phone: raw, error: e instanceof OtpServiceError ? e.message : "Couldn't send the code. Please try again." };
  }
  const { data: row, error } = await admin
    .from("portal_otp_requests")
    .insert({ phone, patient_id: existing?.id ?? null, channel: "SMS", verification_id: verificationId, status: "sent", ip_hash: ipHash })
    .select("id")
    .single();
  if (error || !row) return { step: "phone", phone: raw, error: "Something went wrong. Please try again." };

  (await cookies()).set(JOIN_COOKIE, row.id, { httpOnly: true, secure: true, sameSite: "lax", path: "/p", maxAge: TICKET_TTL_MS / 1000 });
  return { step: "code", phone: raw, masked: maskPhone(phone), notice: `We sent a ${OTP_LENGTH}-digit code by SMS.` };
}

async function ticketId() {
  const id = (await cookies()).get(JOIN_COOKIE)?.value;
  return id && /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

export async function joinVerify(prev: JoinState, formData: FormData): Promise<JoinState> {
  const code = String(formData.get("code") ?? "").replace(/\D/g, "");
  const keep = { ...prev, step: "code" as const, notice: undefined };
  if (!new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code)) return { ...keep, error: `Enter the ${OTP_LENGTH}-digit code.` };
  const id = await ticketId();
  const expired: JoinState = { step: "phone", phone: prev.phone, error: "That code has expired. Request a new one." };
  if (!id) return expired;

  const admin = createAdminClient();
  const { data: req } = await admin.from("portal_otp_requests").select("id, phone, patient_id, verification_id, status, attempts, created_at").eq("id", id).maybeSingle();
  if (!req || req.status !== "sent" || !req.verification_id || Date.now() - new Date(req.created_at).getTime() > CODE_TTL_MS) return expired;
  if (req.attempts >= MAX_ATTEMPTS) {
    await admin.from("portal_otp_requests").update({ status: "failed" }).eq("id", req.id);
    return { step: "phone", phone: prev.phone, error: "Too many wrong codes. Request a new one." };
  }
  await admin.from("portal_otp_requests").update({ attempts: req.attempts + 1 }).eq("id", req.id);

  let result;
  try {
    result = await validateOtp(req.verification_id, code);
  } catch (e) {
    return { ...keep, error: e instanceof OtpServiceError ? e.message : "Couldn't check the code. Please try again." };
  }
  if (result === "wrong_code") return { ...keep, error: "That code isn't right. Check the message and try again." };
  if (result !== "verified") {
    await admin.from("portal_otp_requests").update({ status: "failed" }).eq("id", req.id);
    return { step: "phone", phone: prev.phone, error: result === "too_many" ? "Too many wrong codes. Request a new one." : "That code has expired. Request a new one." };
  }
  await admin.from("portal_otp_requests").update({ status: "verified", verified_at: new Date().toISOString() }).eq("id", req.id);

  // Already a patient (registered at the desk, or signed up before): just sign them in.
  const { data: patient } = await admin.from("patients").select("id, portal_user_id, is_active").eq("phone", req.phone).eq("is_active", true).limit(1).maybeSingle();
  if (patient) {
    if (!req.patient_id) await admin.from("portal_otp_requests").update({ patient_id: patient.id }).eq("id", req.id);
    try {
      await startPortalSession(patient);
    } catch (e) {
      console.error("portal session", e);
      return { step: "phone", phone: prev.phone, error: "We verified your number but couldn't sign you in. Please try again." };
    }
    (await cookies()).delete({ name: JOIN_COOKIE, path: "/p" });
    redirect("/p?welcome=back");
  }
  return { step: "details", phone: prev.phone, masked: maskPhone(req.phone) };
}

/** Creates the patient for the verified number, signs them in and sends them to booking. */
export async function joinCreate(raw: Record<string, string>): Promise<JoinResult> {
  const values = Object.fromEntries(Object.entries(raw ?? {}).map(([k, v]) => [k, typeof v === "string" ? v.slice(0, 1200) : ""]));
  const parsed = signupSchema.safeParse(values);
  const mh = healthErrors(values);
  if (!parsed.success || Object.keys(mh).length) return { fieldErrors: { ...mh, ...(parsed.success ? {} : zodErrors(parsed.error)) } };
  const v = parsed.data;

  const id = await ticketId();
  if (!id) return { error: "Your verification has expired. Please start again." };
  const admin = createAdminClient();
  const { data: ticket } = await admin.from("portal_otp_requests").select("id, phone, patient_id, status, verified_at").eq("id", id).maybeSingle();
  if (!ticket || ticket.status !== "verified" || !ticket.verified_at || Date.now() - new Date(ticket.verified_at).getTime() > TICKET_TTL_MS) {
    return { error: "Your verification has expired. Please start again." };
  }
  if (ticket.patient_id) return { error: "This number already has an account. Please sign in." };

  const { data: branch } = await admin.from("branches").select("id, business_id, is_active").eq("id", v.registered_branch_id).maybeSingle();
  if (!branch?.is_active) return { fieldErrors: { registered_branch_id: "Choose your clinic." } };

  const now = new Date().toISOString();
  const { data: created, error } = await admin
    .from("patients")
    .insert({
      business_id: branch.business_id,
      registered_branch_id: branch.id,
      full_name: v.full_name,
      phone: ticket.phone,
      email: v.email ?? null,
      gender: v.gender,
      date_of_birth: v.date_of_birth,
      source: v.source || "Patient portal",
      address: { line1: v.address_line ?? null, city: v.city ?? null, postal_code: v.postal_code ?? null },
      tags: ["Registered online"],
      notes: `Registered on the patient portal on ${new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })} after verifying this mobile by SMS code. Accepted the privacy notice. Medical history was self-declared; please review it before the first visit.`,
      medical_history: healthRow(v),
      medical_history_declared_at: now,
    })
    .select("id, portal_user_id, code, full_name")
    .single();

  let patient = created;
  if (error) {
    if (error.code !== "23505") return { error: "Couldn't create your account. Please try again or ask reception." };
    // Someone registered this number in the meantime: sign that record in instead.
    const { data: existing } = await admin.from("patients").select("id, portal_user_id, code, full_name").eq("phone", ticket.phone).eq("business_id", branch.business_id).maybeSingle();
    if (!existing) return { error: "Couldn't create your account. Please try again or ask reception." };
    patient = existing;
  }
  if (!patient) return { error: "Couldn't create your account. Please try again or ask reception." };

  const { data: linked } = await admin.from("portal_otp_requests").update({ patient_id: patient.id }).eq("id", ticket.id).is("patient_id", null).select("id");
  if (!linked?.length && !error) return { error: "This verification was already used. Please sign in." };

  if (!error) await notifyReception(branch.id, branch.business_id, patient);

  try {
    await startPortalSession(patient);
  } catch (e) {
    console.error("portal session", e);
    return { error: "Your account is ready, but we couldn't sign you in. Please sign in with your mobile number." };
  }
  (await cookies()).delete({ name: JOIN_COOKIE, path: "/p" });
  redirect("/p/book?welcome=1");
}

/** Reception and the branch manager review self-declared history before the first visit. */
async function notifyReception(branchId: string, businessId: string, p: { id: string; code: string | null; full_name: string }) {
  const admin = createAdminClient();
  const [{ data: home }, { data: extra }] = await Promise.all([
    admin.from("staff_profiles").select("id").eq("is_active", true).in("role_key", ["front_desk", "branch_manager"]).eq("home_branch_id", branchId),
    admin.from("staff_branches").select("staff_id, staff_profiles!inner(id, is_active, role_key)").eq("branch_id", branchId).eq("staff_profiles.is_active", true).in("staff_profiles.role_key", ["front_desk", "branch_manager"]),
  ]);
  let ids = [...new Set([...(home ?? []).map((s) => s.id), ...(extra ?? []).map((s) => s.staff_id)])];
  // No reception set up for this branch yet: tell the clinic's admins instead of nobody.
  if (!ids.length) ids = ((await admin.from("staff_profiles").select("id").eq("business_id", businessId).eq("is_active", true).eq("role_key", "super_admin")).data ?? []).map((s) => s.id);
  if (!ids.length) return;
  await admin.from("staff_notifications").insert(
    ids.map((sid) => ({
      business_id: businessId,
      recipient_staff_id: sid,
      kind: "system",
      title: `New patient registered online · ${p.full_name}`,
      body: `${p.code ?? ""} signed up on the patient portal. Please review their medical history before the first visit.`.trim(),
      link: `/patients/${p.id}`,
    })),
  );
}
