import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 2Factor.in — OTP by SMS. Server-only: the API key never reaches a browser.
 * Client decisions (2026-11-18): SMS is used ONLY for OTP; MAYUR sends no SMS notifications and nothing over WhatsApp.
 *
 * MAYUR makes the code; 2Factor only delivers it with template OTP1 (SMS). The branded "Mayur patient portal" template was delivered as a voice call (1 Dec 2026), so it is not used:
 *   send: GET https://2factor.in/API/V1/{key}/SMS/{10-digit mobile}/{otp}/{template}  → {"Status":"Success","Details":"<session id>"}
 * The code is never stored. The "verification id" handed back to callers (and kept in portal_otp_requests,
 * consent_otp_requests, package session sign-off) is a signed token: `2f1.<expires>.<nonce>.<hmac(expires.nonce.code)>`.
 * Checking a code recomputes the HMAC; wrong guesses are counted per code in public.otp_attempts (5 max).
 *
 * Env: TWOFACTOR_API_KEY (Worker secret), TWOFACTOR_OTP_TEMPLATE (default "OTP1"),
 *      OTP_SIGNING_SECRET (optional Worker secret; the API key is used to sign when it is not set).
 */

export type OtpChannel = "SMS";
export type ValidateResult = "verified" | "wrong_code" | "expired" | "too_many" | "invalid";

export { OTP_LENGTH } from "@/lib/integrations/otp-length";
import { OTP_LENGTH } from "@/lib/integrations/otp-length";

const VALID_FOR_SECONDS = 10 * 60;
const MAX_GUESSES = 5;

export class OtpServiceError extends Error {
  readonly detail: string | null;
  constructor(message: string, detail: string | null = null) {
    super(message);
    this.name = "OtpServiceError";
    this.detail = detail;
  }
}

function config() {
  const apiKey = process.env.TWOFACTOR_API_KEY;
  if (!apiKey) throw new OtpServiceError("SMS codes are not set up yet.");
  return { apiKey, template: process.env.TWOFACTOR_OTP_TEMPLATE || "OTP1", signingKey: process.env.OTP_SIGNING_SECRET || apiKey };
}

export function otpConfigured() {
  return Boolean(process.env.TWOFACTOR_API_KEY);
}

/** "+919876543210" → "9876543210". MAYUR stores E.164; only Indian mobiles are supported. */
function indianMobile(phoneE164: string) {
  const m = /^\+91([6-9]\d{9})$/.exec(phoneE164);
  if (!m) throw new OtpServiceError("Only Indian mobile numbers are supported.");
  return m[1]!;
}

const enc = new TextEncoder();
const b64url = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

async function sign(payload: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(config().signingKey), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(payload)));
}

/** Constant-time string comparison. */
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Uniform random code of OTP_LENGTH digits. */
function makeCode() {
  const max = 10 ** OTP_LENGTH;
  const limit = Math.floor(0xffffffff / max) * max;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0]! >= limit);
  return String(buf[0]! % max).padStart(OTP_LENGTH, "0");
}

/** Sends a one-time code; returns the verification id to check it against. */
export async function sendOtp(phoneE164: string, _channel: OtpChannel = "SMS") {
  const mobile = indianMobile(phoneE164);
  const { apiKey, template } = config();
  const code = makeCode();
  const expires = Math.floor(Date.now() / 1000) + VALID_FOR_SECONDS;
  const nonce = b64url(crypto.getRandomValues(new Uint8Array(18)));
  const verificationId = `2f1.${expires}.${nonce}.${await sign(`${expires}.${nonce}.${code}`)}`;

  const url = `https://2factor.in/API/V1/${encodeURIComponent(apiKey)}/SMS/${mobile}/${code}/${encodeURIComponent(template)}`;
  let res: Response;
  try {
    res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new OtpServiceError("Couldn't reach the SMS service. Please try again.");
  }
  const body = (await res.json().catch(() => ({}))) as { Status?: string; Details?: string };
  if (!res.ok || body.Status !== "Success") {
    const detail = String(body.Details ?? res.status);
    if (/invalid api key|unauthori[sz]ed/i.test(detail)) throw new OtpServiceError("The SMS service rejected our credentials.", detail);
    if (/balance|insufficient|credit/i.test(detail)) throw new OtpServiceError("SMS credits have run out. Please tell the clinic.", detail);
    if (/invalid.*(phone|number|mobile)/i.test(detail)) throw new OtpServiceError("That mobile number can't receive SMS.", detail);
    throw new OtpServiceError("Couldn't send the code. Please try again.", detail);
  }
  return { verificationId, timeoutSeconds: VALID_FOR_SECONDS };
}

/** Checks a code. Never throws for a wrong/expired code — only for service failures. */
export async function validateOtp(verificationId: string, otp: string): Promise<ValidateResult> {
  const m = /^2f1\.(\d{10})\.([A-Za-z0-9_-]{16,64})\.([A-Za-z0-9_-]{43})$/.exec(verificationId);
  if (!m) return "invalid"; // includes codes sent by the old provider (Message Central) before the switch
  const [, exp, nonce, sig] = m as unknown as [string, string, string, string];
  if (Number(exp) < Date.now() / 1000) return "expired";

  // Count the guess before checking it, so a burst of parallel guesses can't slip past the limit.
  const { data: tries, error } = await createAdminClient().rpc("bump_otp_attempt", { p_nonce: nonce });
  if (error || typeof tries !== "number") throw new OtpServiceError("Couldn't check the code right now. Please try again.", error?.message ?? null);
  if (tries > MAX_GUESSES) return "too_many";

  const code = otp.replace(/\D/g, "");
  if (code.length !== OTP_LENGTH) return "wrong_code";
  return same(await sign(`${exp}.${nonce}.${code}`), sig) ? "verified" : "wrong_code";
}
