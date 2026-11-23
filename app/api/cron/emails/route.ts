import { sendEmail } from "@/lib/integrations/resend";
import { patientEmail, staffEmail, staffNotificationEmailed } from "@/lib/email-templates";
import { CANONICAL_ORIGIN } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Email dispatcher. Called by the database (pg_net) when notifications are inserted and every 5 minutes
 * as a retry sweep. The bearer token is checked against the copy in Supabase Vault, so no secret is
 * stored on the Worker. Each notification is sent at most once (claimed in the database, and Resend's
 * idempotency key is the notification id).
 */
export async function POST(request: Request) {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!/^[0-9a-f]{64}$/.test(token)) return new Response("Unauthorized", { status: 401 });
  const db = createAdminClient();
  // Email-queue functions (migration 068, service key only). Typed loosely so this compiles before types are regenerated.
  const rpc = db.rpc.bind(db) as unknown as (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
  const { data: ok } = await rpc("verify_email_dispatch_token", { p_token: token });
  if (ok !== true) return new Response("Unauthorized", { status: 401 });

  const origin = (process.env.APP_URL || CANONICAL_ORIGIN).replace(/\/+$/, "");
  const { data: batch, error } = await rpc("claim_email_batch", { p_limit: 25 });
  if (error) return Response.json({ error: "claim failed" }, { status: 500 });
  const { patients = [], staff = [] } = (batch ?? {}) as {
    patients?: { id: string; title: string; body: string | null; link: string | null; to: string | null; name: string | null; branch: string | null; branch_email: string | null; branch_phone: string | null }[];
    staff?: { id: string; kind: string | null; title: string; body: string | null; link: string | null; to: string | null; name: string | null; active: boolean }[];
  };

  const counts = { sent: 0, failed: 0, no_address: 0, skipped: 0 };
  const mark = async (table: "patient" | "staff", id: string, status: keyof typeof counts) => {
    counts[status]++;
    await rpc("mark_email_result", { p_table: table, p_id: id, p_status: status });
  };

  for (const n of patients) {
    if (!n.to) {
      await mark("patient", n.id, "no_address");
      continue;
    }
    const m = patientEmail({ origin, title: n.title, body: n.body, link: n.link, name: n.name, branch: n.branch, branchPhone: n.branch_phone });
    const r = await sendEmail({ audience: "patient", to: n.to, subject: m.subject, html: m.html, text: m.text, replyTo: n.branch_email ?? undefined, idempotencyKey: `pn-${n.id}` });
    await mark("patient", n.id, "id" in r ? "sent" : r.skipped ? "skipped" : "failed");
  }

  for (const n of staff) {
    if (!staffNotificationEmailed(n) || !n.active) {
      await mark("staff", n.id, "skipped");
      continue;
    }
    if (!n.to) {
      await mark("staff", n.id, "no_address");
      continue;
    }
    const m = staffEmail({ origin, title: n.title, body: n.body, link: n.link, name: n.name });
    const r = await sendEmail({ audience: "staff", to: n.to, subject: m.subject, html: m.html, text: m.text, idempotencyKey: `sn-${n.id}` });
    await mark("staff", n.id, "id" in r ? "sent" : r.skipped ? "skipped" : "failed");
  }

  return Response.json(counts);
}
