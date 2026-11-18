import "server-only";

/**
 * Message Central (VerifyNow) — OTP by SMS. Server-only: the auth token never reaches a browser.
 * Client decisions (2026-11-18): SMS is used ONLY for OTP; MAYUR sends no SMS notifications and nothing over WhatsApp.
 * Message Central generates the code and checks it; we only keep the verificationId it returns.
 *
 *   send:     POST {base}/verification/v3/send?countryCode&customerId&flowType&mobileNumber&otpLength   (header authToken)
 *   validate: GET  {base}/verification/v3/validateOtp?verificationId&code&customerId                     (header authToken)
 *
 * Env: MC_BASE_URL (optional), MC_CUSTOMER_ID, MC_AUTH_TOKEN (Worker secrets in production).
 */

export type OtpChannel = "SMS";
export type ValidateResult = "verified" | "wrong_code" | "expired" | "too_many" | "invalid";

export { OTP_LENGTH } from "./otp-length";
import { OTP_LENGTH } from "./otp-length";

export class MessageCentralError extends Error {
  constructor(
    message: string,
    readonly responseCode: number | null,
  ) {
    super(message);
    this.name = "MessageCentralError";
  }
}

function config() {
  const customerId = process.env.MC_CUSTOMER_ID;
  const authToken = process.env.MC_AUTH_TOKEN;
  if (!customerId || !authToken) throw new MessageCentralError("Message Central is not configured.", null);
  return { base: (process.env.MC_BASE_URL || "https://cpaas.messagecentral.com").replace(/\/+$/, ""), customerId, authToken };
}

export function messageCentralConfigured() {
  return Boolean(process.env.MC_CUSTOMER_ID && process.env.MC_AUTH_TOKEN);
}

/** "+919876543210" → { countryCode: "91", mobileNumber: "9876543210" }. MAYUR stores E.164; only +91 is supported for now. */
function splitIndian(phoneE164: string) {
  const m = /^\+91([6-9]\d{9})$/.exec(phoneE164);
  if (!m) throw new MessageCentralError("Only Indian mobile numbers are supported.", null);
  return { countryCode: "91", mobileNumber: m[1]! };
}

type McResponse = { responseCode?: number | string; message?: string; data?: Record<string, unknown> | null };

async function call(method: "GET" | "POST", path: string, params: Record<string, string>) {
  const { base, customerId, authToken } = config();
  const url = `${base}${path}?${new URLSearchParams({ ...params, customerId })}`;
  let res: Response;
  try {
    res = await fetch(url, { method, headers: { authToken, accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
  } catch {
    throw new MessageCentralError("Couldn't reach the SMS service. Please try again.", null);
  }
  const body = (await res.json().catch(() => ({}))) as McResponse;
  const code = Number(body.responseCode ?? (body.data?.responseCode as string | undefined) ?? res.status);
  return { ok: res.ok, code, body };
}

/** Sends a one-time code; returns the verificationId to validate against. */
export async function sendOtp(phoneE164: string, channel: OtpChannel = "SMS") {
  const { countryCode, mobileNumber } = splitIndian(phoneE164);
  const { ok, code, body } = await call("POST", "/verification/v3/send", {
    countryCode,
    mobileNumber,
    flowType: channel,
    otpLength: String(OTP_LENGTH),
  });
  const verificationId = body.data?.verificationId;
  if (!ok || code !== 200 || !verificationId) {
    if (code === 506) throw new MessageCentralError("A code was sent moments ago. Please wait a minute before asking again.", code);
    if (code === 800) throw new MessageCentralError("Too many codes requested for this number. Please try again later.", code);
    if (code === 401 || code === 403) throw new MessageCentralError("The SMS service rejected our credentials.", code);
    throw new MessageCentralError("Couldn't send the code. Please try again.", code);
  }
  return { verificationId: String(verificationId), timeoutSeconds: Number(body.data?.timeout ?? 60) || 60 };
}

/** Checks a code. Never throws for a wrong/expired code — only for service failures. */
export async function validateOtp(verificationId: string, otp: string): Promise<ValidateResult> {
  const { code, body } = await call("GET", "/verification/v3/validateOtp", { verificationId, code: otp });
  if (code === 200 && body.data?.verificationStatus === "VERIFICATION_COMPLETED") return "verified";
  switch (code) {
    case 702:
      return "wrong_code";
    case 705:
      return "expired";
    case 800:
      return "too_many";
    case 505:
      return "invalid";
    default:
      throw new MessageCentralError("Couldn't check the code right now. Please try again.", code);
  }
}
