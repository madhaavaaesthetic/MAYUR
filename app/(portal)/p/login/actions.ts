"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { hashIp, maskPhone, OTP_COOKIE, startPortalSession } from "@/lib/auth/portal";
import { OtpServiceError, OTP_LENGTH, sendOtp, validateOtp, type OtpChannel } from "@/lib/integrations/twofactor";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeIndianPhone } from "@/lib/utils";
import { CODE_TTL_MS, MAX_ATTEMPTS, pendingCode } from "./pending";

export type PortalLoginState = {
  step: "identify" | "code";
  error?: string;
  notice?: string;
  identifier?: string;
  masked?: string;
  channel?: OtpChannel;
};

const RESEND_COOLDOWN_MS = 45_000;
const LIMITS = { phonePer15m: 3, phonePerDay: 8, ipPerHour: 12 };

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

/** Mobile number (any common Indian format) or the patient ID printed on their card, e.g. MAY-BAM-00012. */
async function findPatient(identifier: string) {
  const admin = createAdminClient();
  const trimmed = identifier.trim();
  if (/[a-z]/i.test(trimmed)) {
    const { data } = await admin.from("patients").select("id, phone, portal_user_id").eq("code", trimmed.toUpperCase()).eq("is_active", true).maybeSingle();
    return { phone: data?.phone ?? null, patient: data?.phone ? data : null };
  }
  const phone = normalizeIndianPhone(trimmed);
  if (!phone) return { phone: null, patient: null };
  const { data } = await admin.from("patients").select("id, phone, portal_user_id").eq("phone", phone).eq("is_active", true).limit(1).maybeSingle();
  return { phone, patient: data };
}

async function countSince(column: "phone" | "ip_hash", value: string, sinceMs: number) {
  const { count } = await createAdminClient()
    .from("portal_otp_requests")
    .select("id", { count: "exact", head: true })
    .eq(column, value)
    .gte("created_at", ago(sinceMs));
  return count ?? 0;
}

async function setOtpCookie(id: string) {
  (await cookies()).set(OTP_COOKIE, id, { httpOnly: true, secure: true, sameSite: "lax", path: "/p", maxAge: CODE_TTL_MS / 1000 });
}

async function send(identifier: string, channel: OtpChannel): Promise<PortalLoginState> {
  const base = { identifier, channel } as const;
  const { phone, patient } = await findPatient(identifier);
  if (!phone) {
    return { step: "identify", ...base, error: /[a-z]/i.test(identifier) ? "We couldn't find that patient ID. Check the card from the clinic, or use your mobile number." : "Enter a 10-digit Indian mobile number." };
  }

  const ipHash = await hashIp((await headers()).get("cf-connecting-ip") ?? (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? null);
  const [recent, today, fromIp] = await Promise.all([
    countSince("phone", phone, 15 * 60_000),
    countSince("phone", phone, 24 * 60 * 60_000),
    ipHash ? countSince("ip_hash", ipHash, 60 * 60_000) : Promise.resolve(0),
  ]);
  if (recent >= LIMITS.phonePer15m || today >= LIMITS.phonePerDay || fromIp >= LIMITS.ipPerHour) {
    return { step: "identify", ...base, error: "Too many codes requested. Please wait a few minutes and try again." };
  }

  const admin = createAdminClient();
  const { data: last } = await admin.from("portal_otp_requests").select("created_at").eq("phone", phone).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (last && Date.now() - new Date(last.created_at).getTime() < RESEND_COOLDOWN_MS) {
    return { step: "code", ...base, masked: maskPhone(phone), error: "A code was just sent. Please wait a moment before asking for another." };
  }

  // Unregistered numbers get the same screen (no patient enumeration) but no message is sent.
  let verificationId: string | null = null;
  if (patient) {
    try {
      verificationId = (await sendOtp(phone, channel)).verificationId;
    } catch (e) {
      return { step: "identify", ...base, error: e instanceof OtpServiceError ? e.message : "Couldn't send the code. Please try again." };
    }
  }

  const { data: row, error } = await admin
    .from("portal_otp_requests")
    .insert({ phone, patient_id: patient?.id ?? null, channel, verification_id: verificationId, status: patient ? "sent" : "unregistered", ip_hash: ipHash })
    .select("id")
    .single();
  if (error || !row) return { step: "identify", ...base, error: "Something went wrong. Please try again." };

  await setOtpCookie(row.id);
  return { step: "code", ...base, masked: maskPhone(phone), notice: `If this number is registered with the clinic, a ${OTP_LENGTH}-digit code is on its way by SMS. No code? Create your account from the sign-in page.` };
}

async function verify(state: PortalLoginState, code: string): Promise<PortalLoginState> {
  const keep = { ...state, step: "code" as const, notice: undefined };
  if (!new RegExp(`^\\d{${OTP_LENGTH}}$`).test(code)) return { ...keep, error: `Enter the ${OTP_LENGTH}-digit code.` };

  const requestId = (await cookies()).get(OTP_COOKIE)?.value;
  if (!requestId || !/^[0-9a-f-]{36}$/i.test(requestId)) return { step: "identify", identifier: state.identifier, channel: state.channel, error: "That code has expired. Request a new one." };

  const admin = createAdminClient();
  const { data: req } = await admin
    .from("portal_otp_requests")
    .select("id, patient_id, verification_id, status, attempts, created_at")
    .eq("id", requestId)
    .maybeSingle();
  if (!req || req.status === "verified" || req.status === "failed" || Date.now() - new Date(req.created_at).getTime() > CODE_TTL_MS) {
    return { step: "identify", identifier: state.identifier, channel: state.channel, error: "That code has expired. Request a new one." };
  }
  if (req.attempts >= MAX_ATTEMPTS) {
    await admin.from("portal_otp_requests").update({ status: "failed" }).eq("id", req.id);
    return { step: "identify", identifier: state.identifier, channel: state.channel, error: "Too many wrong codes. Request a new one." };
  }
  await admin.from("portal_otp_requests").update({ attempts: req.attempts + 1 }).eq("id", req.id);

  if (req.status === "unregistered" || !req.verification_id || !req.patient_id) {
    return { ...keep, error: "That code isn't right. Check the message and try again." };
  }

  let result;
  try {
    result = await validateOtp(req.verification_id, code);
  } catch (e) {
    return { ...keep, error: e instanceof OtpServiceError ? e.message : "Couldn't check the code. Please try again." };
  }
  if (result === "wrong_code") return { ...keep, error: "That code isn't right. Check the message and try again." };
  if (result !== "verified") {
    await admin.from("portal_otp_requests").update({ status: "failed" }).eq("id", req.id);
    return { step: "identify", identifier: state.identifier, channel: state.channel, error: result === "too_many" ? "Too many wrong codes. Request a new one." : "That code has expired. Request a new one." };
  }

  await admin.from("portal_otp_requests").update({ status: "verified", verified_at: new Date().toISOString() }).eq("id", req.id);
  const { data: patient } = await admin.from("patients").select("id, portal_user_id, is_active").eq("id", req.patient_id).maybeSingle();
  if (!patient?.is_active) return { step: "identify", error: "This record isn't active. Please contact the clinic." };

  try {
    await startPortalSession(patient);
  } catch (e) {
    console.error("portal session", e);
    return { step: "identify", error: "We verified your number but couldn't sign you in. Please try again." };
  }
  (await cookies()).delete({ name: OTP_COOKIE, path: "/p" });
  redirect("/p");
}

export async function portalLogin(state: PortalLoginState, formData: FormData): Promise<PortalLoginState> {
  const intent = String(formData.get("intent") ?? "");
  const channel: OtpChannel = "SMS";

  if (intent === "change") {
    // Forget the pending code, so a reload shows the number step rather than the old number's code step.
    (await cookies()).delete({ name: OTP_COOKIE, path: "/p" });
    return { step: "identify", identifier: state.identifier, channel };
  }
  if (intent === "resend") return send(state.identifier || (await pendingCode())?.phone || "", channel);
  if (intent === "verify") return verify(state, String(formData.get("code") ?? "").replace(/\D/g, ""));

  const identifier = String(formData.get("identifier") ?? "").slice(0, 40);
  if (!identifier.trim()) return { step: "identify", channel, error: "Enter your mobile number or patient ID." };
  return send(identifier, channel);
}
