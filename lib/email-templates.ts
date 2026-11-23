import "server-only";

/**
 * HTML emails for notifications. Patients see Madhaav Aesthetic (warm palette, clinic logo, "Powered by
 * MAYUR" small at the end); staff see MAYUR. Table layout + inline styles so Gmail / Outlook render it.
 * Every value is escaped; links are absolute to the app's one address.
 */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

type Base = { origin: string; title: string; body: string | null; link: string | null; name: string | null };

function shell(o: {
  origin: string;
  logo: string;
  logoAlt: string;
  logoWidth: number;
  accent: string;
  bg: string;
  text: string;
  muted: string;
  greeting: string;
  title: string;
  body: string | null;
  button: { label: string; href: string } | null;
  footer: string;
  preheader: string;
}) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(o.title)}</title></head>
<body style="margin:0;padding:0;background:${o.bg};">
<span style="display:none!important;visibility:hidden;opacity:0;height:0;width:0;overflow:hidden">${esc(o.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${o.bg};padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:${o.text};">
<tr><td style="padding:24px 28px 8px;border-bottom:3px solid ${o.accent};"><img src="${o.origin}${o.logo}" alt="${esc(o.logoAlt)}" width="${o.logoWidth}" style="display:block;height:auto;border:0;"></td></tr>
<tr><td style="padding:24px 28px 8px;">
<p style="margin:0 0 12px;font-size:15px;color:${o.muted};">${esc(o.greeting)}</p>
<h1 style="margin:0 0 12px;font-size:20px;line-height:1.35;color:${o.text};">${esc(o.title)}</h1>
${o.body ? `<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:${o.text};">${esc(o.body).replace(/\n/g, "<br>")}</p>` : ""}
${o.button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 24px;"><tr><td style="border-radius:999px;background:${o.accent};"><a href="${o.button.href}" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:999px;">${esc(o.button.label)}</a></td></tr></table>` : ""}
</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #eee;font-size:12px;line-height:1.6;color:${o.muted};">${o.footer}</td></tr>
</table>
</td></tr></table>
</body></html>`;
}

function absolute(origin: string, link: string | null) {
  if (!link || !link.startsWith("/") || link.startsWith("//")) return null;
  return origin + link;
}

/** To a patient, from the clinic. */
export function patientEmail(o: Base & { branch: string | null; branchPhone: string | null }) {
  const href = absolute(o.origin, o.link) ?? `${o.origin}/p`;
  const first = (o.name ?? "").trim().split(/\s+/)[0];
  const contact = [o.branch ? `Madhaav Aesthetic, ${o.branch}` : "Madhaav Aesthetic", o.branchPhone].filter(Boolean).join(" · ");
  const html = shell({
    origin: o.origin,
    logo: "/brand/madhaav-logo.png",
    logoAlt: "Madhaav Aesthetic",
    logoWidth: 180,
    accent: "#c8321f",
    bg: "#fbf7f3",
    text: "#3a1d18",
    muted: "#7c5243",
    greeting: first ? `Hello ${first},` : "Hello,",
    title: o.title,
    body: o.body,
    button: { label: "Open in your patient portal", href },
    preheader: o.body ?? o.title,
    footer: `${esc(contact)}<br>Timeless Beauty, Expertly Delivered.<br><br>You are receiving this because you are a patient of Madhaav Aesthetic. Sign in with your mobile number to see your visits, bills and prescriptions.<br><span style="color:#b59a8c;">Powered by MAYUR</span>`,
  });
  const text = [first ? `Hello ${first},` : "Hello,", "", o.title, o.body ?? "", "", `Open your patient portal: ${href}`, "", contact].join("\n");
  return { subject: o.title, html, text };
}

/** To a staff member, from MAYUR. */
export function staffEmail(o: Base) {
  const href = absolute(o.origin, o.link) ?? `${o.origin}/dashboard`;
  const first = (o.name ?? "").trim().split(/\s+/)[0];
  const html = shell({
    origin: o.origin,
    logo: "/brand/mayur-logo-sm.png",
    logoAlt: "MAYUR",
    logoWidth: 140,
    accent: "#0b4fb3",
    bg: "#f3f6fb",
    text: "#14213d",
    muted: "#5b6b85",
    greeting: first ? `Hi ${first},` : "Hi,",
    title: o.title,
    body: o.body,
    button: { label: "Open in MAYUR", href },
    preheader: o.body ?? o.title,
    footer: `MAYUR · Madhaav Aesthetic &amp; Hair Youth Unified Record System<br>You get this because you work at Madhaav Aesthetic. Notifications are also in the bell at the top of MAYUR.`,
  });
  const text = [first ? `Hi ${first},` : "Hi,", "", o.title, o.body ?? "", "", `Open in MAYUR: ${href}`].join("\n");
  return { subject: `MAYUR · ${o.title}`, html, text };
}

/** Which staff notifications also go by email: task alerts and payslip / salary notices. */
export function staffNotificationEmailed(n: { kind: string | null; link: string | null }) {
  if (n.kind && n.kind.startsWith("task_")) return true;
  if (n.link && n.link.startsWith("/tasks/")) return true;
  if (n.link && n.link.startsWith("/account/payslips")) return true;
  return false;
}

/**
 * Sign-in details for a staff member (new login or a reset by an admin). Sent directly, never through the
 * notification queue, so the password is not stored anywhere. It must be changed at the first sign-in.
 */
export function staffCredentialsEmail(o: { origin: string; name: string | null; email: string; password: string; reason: "new" | "reset"; by: string | null }) {
  const href = `${o.origin}/login`;
  const first = (o.name ?? "").trim().split(/\s+/)[0];
  const title = o.reason === "new" ? "Your MAYUR login is ready" : "Your MAYUR password was reset";
  const intro =
    o.reason === "new"
      ? `${o.by ? `${o.by} created` : "The clinic created"} a login for you on MAYUR, the clinic's software.`
      : `${o.by ? `${o.by} reset` : "The clinic reset"} your MAYUR password. Your old password no longer works.`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#f3f6fb;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f6fb;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#14213d;">
<tr><td style="padding:24px 28px 8px;border-bottom:3px solid #0b4fb3;"><img src="${o.origin}/brand/mayur-logo-sm.png" alt="MAYUR" width="140" style="display:block;height:auto;border:0;"></td></tr>
<tr><td style="padding:24px 28px 8px;">
<p style="margin:0 0 12px;font-size:15px;color:#5b6b85;">${esc(first ? `Hi ${first},` : "Hi,")}</p>
<h1 style="margin:0 0 12px;font-size:20px;color:#14213d;">${esc(title)}</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6;">${esc(intro)}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;background:#f3f6fb;border-radius:12px;margin:0 0 16px;"><tr><td style="padding:14px 16px;font-size:14px;line-height:1.8;">
Sign-in email: <strong>${esc(o.email)}</strong><br>
Temporary password: <strong style="font-family:Consolas,Menlo,monospace;font-size:16px;letter-spacing:1px;">${esc(o.password)}</strong>
</td></tr></table>
<p style="margin:0 0 20px;font-size:14px;line-height:1.6;">You will be asked to choose your own password the first time you sign in. Don't share this email.</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px;"><tr><td style="border-radius:999px;background:#0b4fb3;"><a href="${href}" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:999px;">Sign in to MAYUR</a></td></tr></table>
</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #eee;font-size:12px;line-height:1.6;color:#5b6b85;">If you didn't expect this, tell your clinic admin. MAYUR · Madhaav Aesthetic &amp; Hair Youth Unified Record System</td></tr>
</table></td></tr></table></body></html>`;
  const text = [first ? `Hi ${first},` : "Hi,", "", title, intro, "", `Sign-in email: ${o.email}`, `Temporary password: ${o.password}`, "", "You will be asked to choose your own password the first time you sign in.", `Sign in: ${href}`].join("\n");
  return { subject: title, html, text };
}
