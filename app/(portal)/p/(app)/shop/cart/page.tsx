import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Card, CardHeader } from "@/components/ui/card";
import { CartQty, Checkout } from "@/components/portal/widgets";
import { razorpayConfigured } from "@/lib/integrations/razorpay";
import { formatINR } from "@/lib/money";
import { requirePatient } from "@/lib/portal";
import { shopCatalog } from "@/lib/shop";
import { createAdminClient } from "@/lib/supabase/admin";
import { BackLink } from "@/components/ui/back-link";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Cart" };

export default async function CartPage() {
  const me = await requirePatient();
  const [{ data: cart }, catalog, { data: branches }] = await Promise.all([
    me.supabase.from("shop_carts").select("items").eq("patient_id", me.patientId).maybeSingle(),
    shopCatalog(me.patient.business_id),
    createAdminClient().from("branches").select("id, name").eq("business_id", me.patient.business_id).eq("is_active", true).order("name"),
  ]);
  const lines = ((cart?.items ?? []) as { product_id: string; qty: number }[]).map((i) => ({ ...i, p: catalog.find((c) => c.id === i.product_id) }));
  const subtotal = lines.reduce((s, l) => s + (l.p ? l.p.pricePaise * l.qty : 0), 0);
  const home = me.patient.registered_branch_id;
  return (
    <>
      <BackLink href="/p/shop">Keep shopping</BackLink>
      <Card>
        <CardHeader eyebrow="Shop" title="My cart" />
        {lines.length ? (
          <ul className="divide-y divide-border">
            {lines.map((l) => (
              <li key={l.product_id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-semibold">{l.p?.name ?? "No longer available"}</p>
                  {l.p && (l.p.stock[home] ?? 0) < l.qty && <p className="text-xs text-status-no-show">Only {l.p.stock[home] ?? 0} at your clinic; choose another pickup clinic below if needed.</p>}
                  <div className="mt-1">
                    <CartQty productId={l.product_id} qty={l.qty} />
                  </div>
                </div>
                <span className="shrink-0 tabular-nums">{l.p ? formatINR(l.p.pricePaise * l.qty) : "—"}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-wrap items-center gap-3 px-5 pb-5 text-sm text-text-muted">
            Your cart is empty.
            <Link href="/p/shop" className={buttonClass("primary", "sm")}>
              Browse products
            </Link>
          </div>
        )}
      </Card>
      {lines.length > 0 && (
        <Card>
          <CardHeader eyebrow="Checkout" title="Collect at the clinic" />
          <div className="px-5 pb-5">
            <Checkout subtotal={subtotal} branches={(branches ?? []).map((b) => ({ id: b.id, name: b.name }))} defaultBranch={home} online={razorpayConfigured()} />
          </div>
        </Card>
      )}
    </>
  );
}
