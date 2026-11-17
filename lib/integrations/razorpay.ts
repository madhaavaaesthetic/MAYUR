import "server-only";

/**
 * Razorpay (client-owned account). Server-only; secrets are Worker secrets.
 *   Payment links: POST https://api.razorpay.com/v1/payment_links/ (Basic auth key_id:key_secret)
 *   Webhooks:      X-Razorpay-Signature = hex HMAC-SHA256(raw body, webhook secret); x-razorpay-event-id is unique per event
 * Until real keys are set the Worker holds the placeholder "not-configured", so everything here reports "not connected".
 */

const API = "https://api.razorpay.com/v1";

export function razorpayConfigured() {
  return /^rzp_(live|test)_/.test(process.env.RAZORPAY_KEY_ID ?? "") && (process.env.RAZORPAY_KEY_SECRET ?? "").length > 10;
}

export function razorpayWebhookConfigured() {
  const s = process.env.RAZORPAY_WEBHOOK_SECRET ?? "";
  return s.length >= 8 && s !== "not-configured";
}

export class RazorpayError extends Error {}

export type PaymentLink = { id: string; short_url: string; status: string; reference_id: string };

export async function createPaymentLink(input: {
  amountPaise: number;
  referenceId: string;
  description: string;
  customer: { name: string; contact?: string | null; email?: string | null };
  notes: Record<string, string>;
  expireBySeconds?: number;
  /** Where Razorpay sends the payer afterwards (GET). Informational only; the webhook records the money. */
  callbackUrl?: string;
}): Promise<PaymentLink> {
  if (!razorpayConfigured()) throw new RazorpayError("Razorpay isn't connected yet.");
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise < 100) throw new RazorpayError("Online payments must be at least ₹1.");
  const auth = btoa(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`);
  const body = {
    amount: input.amountPaise,
    currency: "INR",
    accept_partial: false,
    reference_id: input.referenceId.slice(0, 40),
    description: input.description.slice(0, 2000),
    customer: {
      name: input.customer.name,
      ...(input.customer.contact ? { contact: input.customer.contact } : {}),
      ...(input.customer.email ? { email: input.customer.email } : {}),
    },
    // Razorpay doesn't message the patient; staff hand the link over or the patient pays in the portal.
    notify: { sms: false, email: false },
    reminder_enable: false,
    notes: input.notes,
    ...(input.expireBySeconds ? { expire_by: input.expireBySeconds } : {}),
    ...(input.callbackUrl ? { callback_url: input.callbackUrl, callback_method: "get" } : {}),
  };
  let res: Response;
  try {
    res = await fetch(`${API}/payment_links/`, {
      method: "POST",
      headers: { authorization: `Basic ${auth}`, "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new RazorpayError("Couldn't reach Razorpay. Please try again.");
  }
  const json = (await res.json().catch(() => ({}))) as Partial<PaymentLink> & { error?: { description?: string } };
  if (!res.ok || !json.id || !json.short_url) throw new RazorpayError(json.error?.description ?? "Razorpay rejected the payment link.");
  return { id: json.id, short_url: json.short_url, status: json.status ?? "created", reference_id: json.reference_id ?? body.reference_id };
}

/** Verifies X-Razorpay-Signature against the exact raw body (never re-serialised JSON). */
export async function verifyWebhookSignature(rawBody: string, signature: string | null) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !razorpayWebhookConfigured() || !signature) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)));
  const expected = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
  const given = signature.trim().toLowerCase();
  let diff = expected.length ^ given.length;
  for (let i = 0; i < Math.max(expected.length, given.length); i++) diff |= (expected.charCodeAt(i) || 0) ^ (given.charCodeAt(i) || 0);
  return diff === 0;
}
