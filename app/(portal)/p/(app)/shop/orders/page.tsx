import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { OrderActions } from "@/components/portal/widgets";
import { razorpayConfigured } from "@/lib/integrations/razorpay";
import { formatINR } from "@/lib/money";
import { createAdminClient } from "@/lib/supabase/admin";
import { requirePatient } from "@/lib/portal";

export const metadata: Metadata = { title: "My orders" };

const ST: Record<string, { label: string; tone: "neutral" | "info" | "success" | "warning" | "danger" }> = {
  placed: { label: "Placed", tone: "warning" },
  paid: { label: "Paid · being packed", tone: "info" },
  ready: { label: "Ready to collect", tone: "success" },
  collected: { label: "Collected", tone: "neutral" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ placed?: string; paid?: string }> }) {
  const sp = await searchParams;
  const me = await requirePatient();
  const { data: orders } = await me.supabase
    .from("shop_orders")
    .select("id, number, status, pay_mode, total_paise, discount_paise, created_at, cancel_reason, branch_id, shop_order_items(name, qty, total_paise)")
    .eq("patient_id", me.patientId)
    .order("created_at", { ascending: false })
    .limit(50);
  // Patients can't read the branches table directly; names come from the server (as the rest of the portal does).
  const { data: branchRows } = await createAdminClient().from("branches").select("id, name").eq("business_id", me.patient.business_id);
  const branchName = new Map((branchRows ?? []).map((b) => [b.id, b.name]));
  const online = razorpayConfigured();
  return (
    <>
      {sp.placed && <div role="status" className="rounded-[var(--radius-control)] bg-status-completed-tint px-4 py-3 text-sm text-status-completed">Order placed. We&apos;ll tell you when it&apos;s ready to collect.</div>}
      {sp.paid && <div role="status" className="rounded-[var(--radius-control)] bg-[#E3EEF9] px-4 py-3 text-sm text-peacock-deep">Thank you! We&apos;re confirming your payment; this page updates in a moment.</div>}
      <Link href="/p/shop" className="text-sm font-semibold text-peacock hover:underline">
        ← Shop
      </Link>
      <Card>
        <CardHeader eyebrow="Shop" title="My orders" />
        {(orders ?? []).length ? (
          <ul className="divide-y divide-border">
            {(orders ?? []).map((o) => {
              const st = ST[o.status] ?? { label: o.status, tone: "neutral" as const };
              return (
                <li key={o.id} className="px-5 py-4 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {formatINR(o.total_paise)} <span className="font-mono text-xs font-normal text-text-muted">· {o.number}</span>
                      </p>
                      <p className="truncate text-xs text-text-muted">{((o.shop_order_items ?? []) as { name: string; qty: number }[]).map((i) => `${i.name} × ${i.qty}`).join(", ")}</p>
                      <p className="text-xs text-text-muted">
                        Collect at {branchName.get(o.branch_id) ?? "the clinic"} · {o.pay_mode === "online" ? "paid online" : "pay at pickup"}
                        {o.discount_paise > 0 ? ` · saved ${formatINR(o.discount_paise)}` : ""}
                      </p>
                      {o.status === "cancelled" && o.cancel_reason && <p className="text-xs text-text-muted">{o.cancel_reason}</p>}
                    </div>
                    <Badge tone={st.tone} className="shrink-0">
                      {o.status === "placed" && o.pay_mode === "online" ? "Awaiting payment" : st.label}
                    </Badge>
                  </div>
                  {o.status === "placed" && (
                    <div className="mt-2">
                      <OrderActions id={o.id} canPay={o.pay_mode === "online" && online} canCancel />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-5 pb-5 text-sm text-text-muted">No orders yet.</p>
        )}
      </Card>
    </>
  );
}
