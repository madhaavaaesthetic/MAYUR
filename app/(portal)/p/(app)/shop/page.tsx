import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Heart, Package, ShoppingCart } from "lucide-react";
import { Card } from "@/components/ui/card";
import { FavoriteButton } from "@/components/portal/widgets";
import { formatINR } from "@/lib/money";
import { portalSettings, requirePatient } from "@/lib/portal";
import { shopCatalog } from "@/lib/shop";
import { cn } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Shop" };

/** Skin & hair care products to collect at the clinic. Categories, search, favourites. */
export default async function ShopPage({ searchParams }: { searchParams: Promise<{ c?: string; q?: string; fav?: string }> }) {
  const sp = await searchParams;
  const me = await requirePatient();
  const settings = await portalSettings(me.patient.business_id);
  if (!settings.shopEnabled) return <Card className="p-6 text-sm">The online shop is closed right now. Please ask at the clinic.</Card>;
  const [all, { data: cart }] = await Promise.all([shopCatalog(me.patient.business_id), me.supabase.from("shop_carts").select("items, favorites").eq("patient_id", me.patientId).maybeSingle()]);
  const favs = new Set((cart?.favorites ?? []) as string[]);
  const inCart = ((cart?.items ?? []) as { qty: number }[]).reduce((s, i) => s + i.qty, 0);
  const cats = [...new Set(all.map((p) => p.category))].sort();
  const term = (sp.q ?? "").trim().toLowerCase();
  const list = all.filter((p) => (!sp.c || p.category === sp.c) && (!term || p.name.toLowerCase().includes(term)) && (sp.fav !== "1" || favs.has(p.id)));
  const home = me.patient.registered_branch_id;
  const chip = (active: boolean) => cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition-colors", active ? "bg-primary text-white" : "bg-surface text-text border border-border hover:border-primary/40");

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl">Shop</h1>
        <span className="flex items-center gap-2">
          <Link href="/p/shop/orders" className={buttonClass("secondary", "sm")}>
            My orders
          </Link>
          <Link href="/p/shop/cart" className={buttonClass("primary", "sm")} aria-label={inCart > 0 ? `Cart, ${inCart} items` : "Cart"}>
            <ShoppingCart aria-hidden /> Cart
            {inCart > 0 && <span className="rounded-full bg-white px-1.5 text-[11px] text-primary">{inCart}</span>}
          </Link>
        </span>
      </div>
      <form action="/p/shop" className="flex gap-2">
        {sp.c && <input type="hidden" name="c" value={sp.c} />}
        <input name="q" defaultValue={sp.q} placeholder="Search products" aria-label="Search products" className="h-10 flex-1 rounded-[var(--radius-control)] border border-border bg-surface px-3 text-sm" />
      </form>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1">
        <Link href="/p/shop" className={chip(!sp.c && sp.fav !== "1")}>
          All
        </Link>
        <Link href="/p/shop?fav=1" className={chip(sp.fav === "1")}>
          <Heart className="size-3.5" aria-hidden /> Favourites
        </Link>
        {cats.map((c) => (
          <Link key={c} href={`/p/shop?c=${encodeURIComponent(c)}`} className={chip(sp.c === c)}>
            {c}
          </Link>
        ))}
      </div>
      {list.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {list.map((p) => {
            const here = p.stock[home] ?? 0;
            const anywhere = Object.values(p.stock).some((n) => n > 0);
            return (
              <li key={p.id} className="relative flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface">
                <span className="absolute right-1.5 top-1.5 z-10 rounded-full bg-surface/90">
                  <FavoriteButton productId={p.id} on={favs.has(p.id)} />
                </span>
                <Link href={`/p/shop/${p.id}`} className="flex flex-1 flex-col">
                  <div className="flex aspect-square items-center justify-center bg-shell">
                    {p.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.image} alt="" className="size-full object-cover" loading="lazy" />
                    ) : (
                      <Package className="size-10 text-text-muted" aria-hidden />
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-1 p-3">
                    <span className="line-clamp-2 text-sm font-semibold">{p.name}</span>
                    <span className="mt-auto text-sm tabular-nums">
                      {formatINR(p.pricePaise)}
                      {p.mrpPaise && <span className="ml-1 text-xs text-text-muted line-through">{formatINR(p.mrpPaise)}</span>}
                    </span>
                    <span className={cn("text-[11px]", here > 0 ? "text-status-completed" : "text-text-muted")}>{here > 0 ? "In stock" : anywhere ? "At another clinic" : "Out of stock"}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-text-muted">{all.length ? "Nothing matches." : "Products will appear here soon."}</p>
      )}
    </>
  );
}
