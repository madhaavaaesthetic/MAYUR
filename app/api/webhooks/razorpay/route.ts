import { razorpayWebhookConfigured, verifyWebhookSignature } from "@/lib/integrations/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * POST /api/webhooks/razorpay — configure in the Razorpay dashboard with events payment_link.paid
 * (others are stored for the record). Signature is checked on the raw body; each x-razorpay-event-id
 * is stored once, and the payment itself is applied idempotently by apply_razorpay_link_payment.
 * Replies 2xx for anything we've safely recorded so Razorpay stops retrying; 5xx only when we failed.
 */
export async function POST(request: Request) {
  if (!razorpayWebhookConfigured()) return new Response("Razorpay not configured", { status: 503 });
  const raw = await request.text();
  if (!(await verifyWebhookSignature(raw, request.headers.get("x-razorpay-signature")))) {
    return new Response("Invalid signature", { status: 401 });
  }

  let body: { event?: string; payload?: Record<string, { entity?: Record<string, unknown> }> };
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const event = body.event ?? "unknown";
  const eventId = request.headers.get("x-razorpay-event-id") ?? `${event}:${(body.payload?.payment?.entity?.id as string | undefined) ?? crypto.randomUUID()}`;
  const db = createAdminClient();

  const { data: inserted, error: insertError } = await db
    .from("razorpay_events")
    .upsert({ event_id: eventId, event, payload: body as never }, { onConflict: "event_id", ignoreDuplicates: true })
    .select("event_id");
  if (insertError) return new Response("Store failed", { status: 500 });
  if (!inserted?.length) {
    // Seen before: done unless the earlier attempt never finished.
    const { data: prev } = await db.from("razorpay_events").select("processed_at").eq("event_id", eventId).maybeSingle();
    if (prev?.processed_at) return Response.json({ ok: true, duplicate: true });
  }

  let result = "ignored";
  if (event === "payment_link.paid") {
    const link = body.payload?.payment_link?.entity ?? {};
    const pay = body.payload?.payment?.entity ?? {};
    const { data, error } = await db.rpc("apply_razorpay_link_payment", {
      p_rzp_link_id: String(link.id ?? ""),
      p_rzp_payment_id: String(pay.id ?? ""),
      p_amount_paise: Number(pay.amount ?? link.amount_paid ?? 0),
      p_method: String(pay.method ?? ""),
    });
    if (error) return new Response("Apply failed", { status: 500 }); // Razorpay retries; the function is idempotent
    result = data ?? "applied";
  } else if (event === "payment_link.expired" || event === "payment_link.cancelled") {
    const link = body.payload?.payment_link?.entity ?? {};
    await db
      .from("payment_links")
      .update({ status: event === "payment_link.expired" ? "expired" : "cancelled" })
      .eq("rzp_link_id", String(link.id ?? ""))
      .neq("status", "paid");
    result = "status updated";
  }

  await db.from("razorpay_events").update({ processed_at: new Date().toISOString(), result }).eq("event_id", eventId);
  return Response.json({ ok: true, result });
}
