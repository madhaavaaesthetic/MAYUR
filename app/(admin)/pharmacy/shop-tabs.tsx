import Link from "next/link";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { EMPTY_PROMO, promoToValues } from "@/lib/promo-values";
import { OrderStaffActions, PromoForm, PromoToggle, ShopItemEditor } from "./shop-widgets";

const ORDER_TONE: Record<string, "neutral" | "warning" | "info" | "success" | "danger"> = { placed: "warning", paid: "info", ready: "success", collected: "neutral", cancelled: "neutral" };

/** Patient shop orders for this branch: pack → mark ready → bill at pickup (collected). */
export async function OnlineOrdersTab({ branchId, canBill }: { branchId: string; canBill: boolean }) {
  const supabase = await createClient();
  const { data: orders } = await supabase
    .from("shop_orders")
    .select("id, number, status, pay_mode, subtotal_paise, discount_paise, total_paise, notes, created_at, paid_at, invoice_id, cancel_reason, patients(id, full_name, code, phone), shop_order_items(name, qty, total_paise)")
    .eq("branch_id", branchId)
    .order("created_at", { ascending: false })
    .limit(100);
  const open = (orders ?? []).filter((o) => ["placed", "paid", "ready"].includes(o.status));
  const closed = (orders ?? []).filter((o) => !["placed", "paid", "ready"].includes(o.status));
  const Row = ({ o }: { o: NonNullable<typeof orders>[number] }) => {
    const p = o.patients as { id: string; full_name: string; code: string; phone: string | null } | null;
    return (
      <li className="px-5 py-3 text-sm">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Badge tone={ORDER_TONE[o.status] ?? "neutral"}>{o.status === "placed" && o.pay_mode === "online" ? "awaiting payment" : o.status}</Badge>
          <span className="font-mono text-xs">{o.number}</span>
          {p && (
            <Link href={`/patients/${p.id}`} className="font-semibold hover:underline">
              {p.full_name}
            </Link>
          )}
          <span className="text-text-muted">· {formatDateTime(o.created_at)}</span>
          <span className="ml-auto font-semibold tabular-nums">{formatINR(o.total_paise)}</span>
        </div>
        <p className="mt-1 text-text-muted">{((o.shop_order_items ?? []) as { name: string; qty: number }[]).map((i) => `${i.name} × ${i.qty}`).join(", ")}</p>
        <p className="text-xs text-text-muted">
          {o.pay_mode === "online" ? (o.paid_at ? "Paid online (in the patient's wallet; use Wallet when billing)" : "Online payment pending") : "Pays at pickup"}
          {o.discount_paise > 0 ? ` · promo − ${formatINR(o.discount_paise)}` : ""}
          {o.notes ? ` · “${o.notes}”` : ""}
          {o.cancel_reason ? ` · ${o.cancel_reason}` : ""}
        </p>
        {["placed", "paid", "ready"].includes(o.status) && (
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <OrderStaffActions id={o.id} status={o.status} payMode={o.pay_mode} />
            {canBill && o.status !== "placed" && (
              <Link href={`/billing/new?order=${o.id}`} className={buttonClass("secondary", "sm")}>
                Bill &amp; hand over
              </Link>
            )}
          </div>
        )}
        {o.invoice_id && (
          <Link href={`/billing/${o.invoice_id}`} className="mt-1 inline-block text-xs font-semibold text-peacock hover:underline">
            Invoice
          </Link>
        )}
      </li>
    );
  };
  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader title={`To prepare / hand over (${open.length})`} eyebrow="Orders from the patient portal · stock is taken when the order is billed" />
        {open.length ? <ul className="divide-y divide-border">{open.map((o) => <Row key={o.id} o={o} />)}</ul> : <EmptyState title="No open orders" />}
      </Card>
      {closed.length > 0 && (
        <Card>
          <CardHeader title="Recent" />
          <ul className="divide-y divide-border">{closed.slice(0, 30).map((o) => <Row key={o.id} o={o} />)}</ul>
        </Card>
      )}
    </div>
  );
}

/** What patients see in the shop (publish products, categories, photos) and promo codes. */
export async function OnlineShopTab({ canEdit }: { canEdit: boolean }) {
  const supabase = await createClient();
  const [{ data: products }, { data: items }, { data: promos }] = await Promise.all([
    supabase.from("products").select("id, name, strength, unit, selling_price_paise, purpose").eq("is_active", true).neq("purpose", "internal").order("name"),
    supabase.from("shop_items").select("product_id, visible, title, category, description, image_path, sort"),
    supabase.from("promos").select("*").order("created_at", { ascending: false }),
  ]);
  const byProduct = new Map((items ?? []).map((i) => [i.product_id, i]));
  const categories = [...new Set((items ?? []).map((i) => i.category).filter((c): c is string => !!c))].sort();
  const usage = new Map<string, number>();
  if ((promos ?? []).length) {
    const { data: used } = await supabase.from("shop_orders").select("promo_id").not("promo_id", "is", null).neq("status", "cancelled");
    for (const u of used ?? []) usage.set(u.promo_id!, (usage.get(u.promo_id!) ?? 0) + 1);
  }
  return (
    <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
      <Card>
        <CardHeader title="Products in the shop" eyebrow="Price and stock come from the product; patients collect at a branch" />
        <ul className="divide-y divide-border">
          {(products ?? []).map((p) => {
            const it = byProduct.get(p.id);
            const img = it?.image_path ? supabase.storage.from("shop-images").getPublicUrl(it.image_path).data.publicUrl : null;
            return (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-2.5 text-sm">
                {img ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={img} alt="" className="size-10 rounded-[var(--radius-control)] border border-border object-cover" />
                ) : (
                  <span className="grid size-10 place-items-center rounded-[var(--radius-control)] border border-dashed border-border text-[10px] text-text-muted">No photo</span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{[p.name, p.strength].filter(Boolean).join(" ")}</span>
                  <span className="text-text-muted"> · {formatINR(p.selling_price_paise)} / {p.unit}</span>
                  {it?.category && <span className="text-text-muted"> · {it.category}</span>}
                </span>
                {it ? <Badge tone={it.visible ? "success" : "neutral"}>{it.visible ? "In shop" : "Hidden"}</Badge> : <Badge tone="neutral">Not listed</Badge>}
                {canEdit && (
                  <ShopItemEditor
                    productId={p.id}
                    categories={categories}
                    initial={{ visible: it?.visible ?? true, title: it?.title ?? "", category: it?.category ?? "", description: it?.description ?? "", sort: it?.sort ?? 0, published: !!it }}
                  />
                )}
              </li>
            );
          })}
          {!products?.length && <li className="px-5 py-4 text-sm text-text-muted">Add resale products under Products first.</li>}
        </ul>
      </Card>
      <Card className="self-start">
        <CardHeader title="Promo codes" eyebrow="Patients enter these at checkout" />
        <div className="flex flex-col gap-4 p-5">
          {canEdit && <PromoForm id={null} initial={EMPTY_PROMO} />}
          <ul className="divide-y divide-border text-sm">
            {(promos ?? []).map((p) => (
              <li key={p.id} className="py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold">{p.code}</span>
                  <span>{p.kind === "percent" ? `${p.value}% off` : `${formatINR(Number(p.value) * 100)} off`}</span>
                  <Badge tone={p.is_active ? "success" : "neutral"}>{p.is_active ? "On" : "Off"}</Badge>
                  <span className="text-xs text-text-muted">
                    used {usage.get(p.id) ?? 0}
                    {p.usage_limit ? ` / ${p.usage_limit}` : ""}
                    {p.ends_on ? ` · until ${p.ends_on}` : ""}
                  </span>
                  {canEdit && <PromoToggle id={p.id} active={p.is_active} />}
                </div>
                {canEdit && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-text-muted">Edit</summary>
                    <div className="mt-2">
                      <PromoForm id={p.id} initial={promoToValues({ ...p, value: Number(p.value) })} />
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </div>
      </Card>
    </div>
  );
}
