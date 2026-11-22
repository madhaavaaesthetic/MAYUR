import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Package } from "lucide-react";
import { Card } from "@/components/ui/card";
import { AddToCart, FavoriteButton, NotifyMeButton } from "@/components/portal/widgets";
import { formatINR } from "@/lib/money";
import { requirePatient } from "@/lib/portal";
import { shopCatalog } from "@/lib/shop";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Product" };

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const me = await requirePatient();
  const [[p], { data: cart }, { data: branches }] = await Promise.all([
    shopCatalog(me.patient.business_id, id),
    me.supabase.from("shop_carts").select("items, favorites").eq("patient_id", me.patientId).maybeSingle(),
    createAdminClient().from("branches").select("id, name").eq("business_id", me.patient.business_id).eq("is_active", true).order("name"),
  ]);
  if (!p) notFound();
  const inCart = ((cart?.items ?? []) as { product_id: string; qty: number }[]).find((i) => i.product_id === p.id)?.qty ?? 0;
  const home = me.patient.registered_branch_id;
  const max = Math.max(0, ...Object.values(p.stock));
  return (
    <>
      <Link href="/p/shop" className="text-sm font-semibold text-peacock hover:underline">
        ← Shop
      </Link>
      <Card className="overflow-hidden">
        <div className="flex aspect-[4/3] items-center justify-center bg-shell">
          {p.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.image} alt={p.name} className="size-full object-contain" />
          ) : (
            <Package className="size-16 text-text-muted" aria-hidden />
          )}
        </div>
        <div className="flex flex-col gap-3 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">{p.category}</p>
              <h1 className="text-xl font-semibold">{p.name}</h1>
            </div>
            <FavoriteButton productId={p.id} on={((cart?.favorites ?? []) as string[]).includes(p.id)} />
          </div>
          <p className="text-lg tabular-nums">
            {formatINR(p.pricePaise)} <span className="text-sm text-text-muted">per {p.unit}</span>
            {p.mrpPaise && <span className="ml-2 text-sm text-text-muted line-through">MRP {formatINR(p.mrpPaise)}</span>}
          </p>
          {p.description && <p className="whitespace-pre-wrap text-sm text-text-muted">{p.description}</p>}
          <ul className="text-sm">
            {(branches ?? []).map((b) => (
              <li key={b.id} className="flex justify-between">
                <span>{b.name}</span>
                <span className={(p.stock[b.id] ?? 0) > 0 ? "text-status-completed" : "text-text-muted"}>{(p.stock[b.id] ?? 0) > 0 ? "In stock" : "Out of stock"}</span>
              </li>
            ))}
          </ul>
          {max > 0 ? <AddToCart productId={p.id} inCart={inCart} max={max} /> : <NotifyMeButton productId={p.id} branchId={home} />}
          <p className="text-xs text-text-muted">Collect at the clinic. Some products are dispensed only with a doctor&apos;s advice; the pharmacist will check with you at pickup.</p>
        </div>
      </Card>
    </>
  );
}
