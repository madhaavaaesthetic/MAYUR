import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Patient-portal sessions. A patient's Supabase auth user is created on their first OTP login and
 * linked through patients.portal_user_id; there is no self-signup and no password. The user carries
 * app_metadata.kind = "patient" (in the JWT) so proxy.ts keeps patients inside /p and staff outside it.
 */

export const OTP_COOKIE = "mayur_otp";
export const PORTAL_KIND = "patient";

/** Patient auth users get a synthetic address on a reserved TLD; no email is ever sent to it. */
const portalEmail = (patientId: string) => `${patientId}@portal.mayur.invalid`;

export function isPatientClaims(claims: { app_metadata?: unknown } | null | undefined) {
  const meta = claims?.app_metadata as { kind?: string } | undefined;
  return meta?.kind === PORTAL_KIND;
}

/** "+919876543210" → "+91 ••••• •3210" */
export function maskPhone(phone: string) {
  return `${phone.slice(0, 3)} ••••• •${phone.slice(-4)}`;
}

export async function hashIp(ip: string | null) {
  if (!ip) return null;
  const data = new TextEncoder().encode(`mayur-portal:${ip}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Signs the verified patient in on this request's cookies. Server Actions / Route Handlers only.
 * Uses an admin-generated magic-link token that is redeemed immediately server-side (nothing is emailed).
 */
export async function startPortalSession(patient: { id: string; portal_user_id: string | null }) {
  const admin = createAdminClient();
  const email = portalEmail(patient.id);

  if (!patient.portal_user_id) {
    const { error } = await admin.auth.admin.createUser({ email, email_confirm: true, app_metadata: { kind: PORTAL_KIND } });
    // A previous attempt may have created the user but failed before linking — carry on and link below.
    if (error && error.code !== "email_exists") throw new Error(`Portal user create failed: ${error.message}`);
  }

  // Existing linked users keep their own email (it may predate this scheme), so look it up.
  let loginEmail = email;
  if (patient.portal_user_id) {
    const { data, error } = await admin.auth.admin.getUserById(patient.portal_user_id);
    if (error || !data.user?.email) throw new Error("Linked portal user is missing.");
    loginEmail = data.user.email;
    if (!isPatientClaims(data.user)) {
      await admin.auth.admin.updateUserById(data.user.id, { app_metadata: { ...data.user.app_metadata, kind: PORTAL_KIND } });
    }
  }

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: loginEmail });
  if (linkError || !link.properties?.hashed_token || !link.user) throw new Error(`Portal link failed: ${linkError?.message ?? "no token"}`);

  if (!patient.portal_user_id) {
    const { error } = await admin.from("patients").update({ portal_user_id: link.user.id }).eq("id", patient.id).is("portal_user_id", null);
    if (error) throw new Error(`Portal link to patient failed: ${error.message}`);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token });
  if (error) throw new Error(`Portal session failed: ${error.message}`);
}
