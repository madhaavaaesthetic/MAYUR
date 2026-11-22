import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export type ShopProduct = {
  id: string;
  name: string;
  description: string | null;
  category: string;
  pricePaise: number;
  mrpPaise: number | null;
  unit: string;
  image: string | null;
  /** sellable units per branch (on hand minus expired) */
  stock: Record<string, number>;
};

/** Online catalogue: products the pharmacy published to the shop, with branch stock. Not personal data → admin read. */
export async function shopCatalog(businessId: string, productId?: string): Promise<ShopProduct[]> {
  const db = createAdminClient();
  let q = db
    .from("shop_items")
    .select("product_id, title, description, category, image_path, sort, products!inner(id, name, strength, unit, selling_price_paise, mrp_paise, is_active)")
    .eq("business_id", businessId)
    .eq("visible", true)
    .eq("products.is_active", true)
    .order("sort")
    .limit(500);
  if (productId) q = q.eq("product_id", productId);
  const { data: items } = await q;
  const ids = (items ?? []).map((i) => i.product_id);
  const { data: levels } = ids.length ? await db.from("stock_levels").select("product_id, branch_id, on_hand, expired_qty").in("product_id", ids) : { data: [] };
  return (items ?? []).map((i) => {
    const p = i.products as unknown as { id: string; name: string; strength: string | null; unit: string; selling_price_paise: number; mrp_paise: number | null };
    const stock: Record<string, number> = {};
    for (const l of (levels ?? []).filter((x) => x.product_id === i.product_id)) stock[l.branch_id!] = Math.max(0, Math.floor(Number(l.on_hand ?? 0) - Number(l.expired_qty ?? 0)));
    return {
      id: p.id,
      name: i.title?.trim() || [p.name, p.strength].filter(Boolean).join(" "),
      description: i.description,
      category: i.category?.trim() || "Other",
      pricePaise: p.selling_price_paise,
      mrpPaise: p.mrp_paise && p.mrp_paise > p.selling_price_paise ? p.mrp_paise : null,
      unit: p.unit,
      image: i.image_path ? db.storage.from("shop-images").getPublicUrl(i.image_path).data.publicUrl : null,
      stock,
    };
  });
}
