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

export type ExitKind = "resigned" | "left" | "suspended" | "terminated" | "reinstated";

/**
 * Letter to a staff member who is removed (resigned / left / terminated), suspended, or reinstated after a
 * suspension. Sent the moment it's recorded, signed by the person who recorded it, with their remarks.
 */
export function staffExitEmail(o: {
  origin: string;
  kind: ExitKind;
  name: string;
  employeeCode: string | null;
  role: string;
  branch: string;
  business: string;
  joinedOn: string | null;
  effectiveOn: string;
  reason: string | null;
  remarks: string;
  signer: { name: string; role: string; branch: string };
  signedAt: string;
  contact: string | null;
}) {
  const first = o.name.trim().split(/\s+/)[0] ?? o.name;
  const subject = {
    resigned: `Acceptance of your resignation — ${o.business}`,
    left: `Relieving confirmation — ${o.business}`,
    suspended: `Notice of suspension — ${o.business}`,
    terminated: `Notice of termination of employment — ${o.business}`,
    reinstated: `Your suspension has been lifted — ${o.business}`,
  }[o.kind];
  const opening = {
    resigned: `This is to confirm that your resignation from ${o.business} (${o.branch}) has been accepted. Your last working day is ${o.effectiveOn}.`,
    left: `This confirms that you have left the services of ${o.business} (${o.branch}) with effect from ${o.effectiveOn}.`,
    suspended: `You are suspended from duty at ${o.business} (${o.branch}) with effect from ${o.effectiveOn}, pending review. During the suspension please do not attend the clinic or act for the clinic with patients unless you are asked to.`,
    terminated: `Your employment with ${o.business} (${o.branch}) is terminated with effect from ${o.effectiveOn}.`,
    reinstated: `Your suspension has been lifted. You may resume your duties at ${o.business} (${o.branch}) from ${o.effectiveOn}.`,
  }[o.kind];
  const next: string[] =
    o.kind === "reinstated"
      ? [
          "Your MAYUR login works again. Sign in with your usual email and password (use Forgot password if needed).",
          "Report to your Center Head on your first day back to pick up your schedule and pending work.",
        ]
      : [
          "Your MAYUR login has been switched off. Patient records and clinic systems can no longer be opened with it.",
          "Return all clinic property to your Center Head: ID card, keys, uniform, devices, and any patient files or documents.",
          "Your open tasks have been passed back to your team. Hand over anything else that is pending.",
          o.kind === "suspended"
            ? "Pay during the suspension follows clinic policy. HR will contact you about the review."
            : "Salary and dues up to the effective date are settled in the next pay cycle after clearance (property returned), as per clinic policy.",
          ...(o.kind === "resigned" || o.kind === "left" ? ["Your relieving and experience letter is available from HR after clearance."] : []),
          "Patient information you saw at work stays confidential after you leave, as agreed in your SOP acknowledgement.",
        ];
  const facts: [string, string][] = [
    ["Name", o.name],
    ...(o.employeeCode ? ([["Employee code", o.employeeCode]] as [string, string][]) : []),
    ["Role", o.role],
    ["Branch", o.branch],
    ...(o.joinedOn ? ([["Joined on", o.joinedOn]] as [string, string][]) : []),
    ["Effective date", o.effectiveOn],
    ...(o.reason ? ([["Reason", o.reason]] as [string, string][]) : []),
  ];
  const para = (t: string) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;">${esc(t)}</p>`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f3f6fb;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f6fb;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#14213d;">
<tr><td style="padding:24px 28px 8px;border-bottom:3px solid #0b4fb3;"><img src="${o.origin}/brand/mayur-logo-sm.png" alt="MAYUR" width="140" style="display:block;height:auto;border:0;"></td></tr>
<tr><td style="padding:24px 28px 8px;">
<p style="margin:0 0 12px;font-size:15px;color:#5b6b85;">Dear ${esc(first)},</p>
<h1 style="margin:0 0 14px;font-size:20px;color:#14213d;">${esc(subject.split(" — ")[0]!)}</h1>
${para(opening)}
<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;background:#f3f6fb;border-radius:12px;margin:0 0 16px;"><tr><td style="padding:12px 16px;font-size:14px;line-height:1.8;">
${facts.map(([k, v]) => `<span style="color:#5b6b85;">${esc(k)}:</span> <strong>${esc(v)}</strong>`).join("<br>")}
</td></tr></table>
<p style="margin:0 0 6px;font-size:13px;font-weight:bold;color:#5b6b85;text-transform:uppercase;letter-spacing:.5px;">Remarks</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6;white-space:pre-wrap;border-left:3px solid #0b4fb3;padding-left:12px;">${esc(o.remarks)}</p>
<p style="margin:0 0 6px;font-size:13px;font-weight:bold;color:#5b6b85;text-transform:uppercase;letter-spacing:.5px;">What happens next</p>
<ul style="margin:0 0 18px;padding-left:20px;font-size:14px;line-height:1.7;">${next.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>
${o.contact ? para(`Questions: ${o.contact}`) : ""}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;"><tr><td style="font-size:15px;line-height:1.5;">
<span style="font-family:'Brush Script MT','Segoe Script',cursive;font-size:24px;color:#0b4fb3;">${esc(o.signer.name)}</span><br>
<strong>${esc(o.signer.name)}</strong><br>${esc(o.signer.role)} · ${esc(o.signer.branch)}<br>
<span style="font-size:12px;color:#5b6b85;">Signed electronically in MAYUR on ${esc(o.signedAt)}</span>
</td></tr></table>
</td></tr>
<tr><td style="padding:16px 28px 24px;border-top:1px solid #eee;font-size:12px;line-height:1.6;color:#5b6b85;">${esc(o.business)} · sent through MAYUR. Keep this email for your records.</td></tr>
</table></td></tr></table></body></html>`;
  const text = [
    `Dear ${first},`,
    "",
    subject.split(" — ")[0],
    "",
    opening,
    "",
    ...facts.map(([k, v]) => `${k}: ${v}`),
    "",
    "Remarks:",
    o.remarks,
    "",
    "What happens next:",
    ...next.map((n) => `- ${n}`),
    ...(o.contact ? ["", `Questions: ${o.contact}`] : []),
    "",
    `Signed: ${o.signer.name}, ${o.signer.role} · ${o.signer.branch}`,
    `Signed electronically in MAYUR on ${o.signedAt}`,
  ].join("\n");
  return { subject, html, text };
}
