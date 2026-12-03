import "server-only";

/**
 * Email through Resend. Client decision (24 Nov 2026): patients hear from the clinic, staff from the
 * software — so the sender is chosen by audience, never by the caller:
 *   patient → RESEND_FROM_PATIENTS  "Madhaav Aesthetic <no-reply@madhaavaaesthetic.com>"
 *   staff   → RESEND_FROM_STAFF     "MAYUR <no-reply@mayur360.com>"
 * Both domains are verified in Resend. Email + in-app are the only notification channels (no SMS
 * notifications, no WhatsApp). The API key is a Worker secret; nothing here logs addresses or bodies.
 */

export type EmailAudience = "patient" | "staff";

export type EmailInput = {
  audience: EmailAudience;
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  /** e.g. the branch's email, so a patient's reply reaches the clinic instead of no-reply. */
  replyTo?: string;
  /** Stops a retried request from sending twice (Resend keeps it for 24 h). */
  idempotencyKey?: string;
};

export type EmailResult = { id: string } | { error: string; skipped?: boolean };

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
/** Reserved names that can never receive mail (RFC 2606/6761): portal placeholders, test logins. */
const UNDELIVERABLE = /\.(invalid|test|example|localhost)$|@example\.(com|net|org)$/;

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_PATIENTS && process.env.RESEND_FROM_STAFF);
}

export function senderFor(audience: EmailAudience) {
  return audience === "patient" ? process.env.RESEND_FROM_PATIENTS : process.env.RESEND_FROM_STAFF;
}

export async function sendEmail(input: EmailInput): Promise<EmailResult> {
  const key = process.env.RESEND_API_KEY;
  const from = senderFor(input.audience);
  if (!key || !from) return { error: "Email is not configured.", skipped: true };
  const to = (Array.isArray(input.to) ? input.to : [input.to]).map((t) => t.trim().toLowerCase()).filter((t) => EMAIL.test(t) && !UNDELIVERABLE.test(t));
  if (!to.length) return { error: "No valid recipient.", skipped: true };
  if (to.length > 50) return { error: "Too many recipients." };
  const subject = input.subject.replace(/[\r\n]+/g, " ").trim().slice(0, 200);
  if (!subject) return { error: "Missing subject." };

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(input.idempotencyKey ? { "Idempotency-Key": input.idempotencyKey.slice(0, 256) } : {}),
    },
    body: JSON.stringify({
      from,
      to,
      subject,
      html: input.html,
      ...(input.text ? { text: input.text } : {}),
      ...(input.replyTo && EMAIL.test(input.replyTo) ? { reply_to: input.replyTo } : {}),
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
  if (!res.ok || !body.id) return { error: body.message ?? `Email failed (${res.status}).` };
  return { id: body.id };
}
