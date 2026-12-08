import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { CatalogItem } from "./invoice-builder";

type Db = Awaited<ReturnType<typeof createClient>>;

/** Everything the invoice builder offers (services, packages, pharmacy products), staff list and rounding setting. Shared by New and Edit invoice. */
export async function loadBillingCatalog(supabase: Db, branchIds: string[]) {
  const [{ data: services }, { data: svcPrices }, { data: packages }, { data: pkgPrices }, { data: staff }, { data: setting }, { data: products }, { data: internal }] = await Promise.all([
    supabase.from("services").select("id, code, name, sac_code, gst_rate").eq("is_active", true).order("name"),
    supabase.from("service_branch_prices").select("service_id, branch_id, price_paise").in("branch_id", branchIds).eq("is_available", true),
    supabase.from("packages").select("id, code, name, gst_rate, total_sessions").eq("is_active", true).order("name"),
    supabase.from("package_branch_prices").select("package_id, branch_id, price_paise").in("branch_id", branchIds).eq("is_available", true),
    supabase.from("staff_profiles").select("id, full_name, role_key, home_branch_id").eq("is_active", true).order("full_name"),
    supabase.from("settings").select("value").is("branch_id", null).eq("key", "billing.round_to_rupee").maybeSingle(),
    supabase.from("products").select("id, name, strength, unit, hsn, gst_pct, selling_price_paise, generic_name, purpose").eq("is_active", true).neq("purpose", "internal").order("name"),
    supabase.from("products").select("id, name, strength, unit, hsn, gst_pct, selling_price_paise, cost_paise").eq("is_active", true).eq("purpose", "internal").order("name"),
  ]);

  const catalog: CatalogItem[] = [
    ...(services ?? []).map((s) => ({
      kind: (s.code === "CONSULT" ? "consultation" : "service") as CatalogItem["kind"],
      id: s.id,
      name: s.name,
      sacCode: s.sac_code,
      gstPct: Number(s.gst_rate),
      prices: Object.fromEntries((svcPrices ?? []).filter((p) => p.service_id === s.id).map((p) => [p.branch_id, p.price_paise])),
    })),
    ...(packages ?? []).map((p) => ({
      kind: "package" as const,
      id: p.id,
      name: `${p.name} (${p.total_sessions} sessions)`,
      sacCode: null,
      gstPct: Number(p.gst_rate),
      prices: Object.fromEntries((pkgPrices ?? []).filter((x) => x.package_id === p.id).map((x) => [x.branch_id, x.price_paise])),
    })),
    // Pharmacy products: one selling price for every branch; stock is taken FEFO when the invoice is saved.
    ...(products ?? []).map((p) => ({
      kind: "product" as const,
      id: p.id,
      name: [p.name, p.strength].filter(Boolean).join(" ") + ` (${p.unit})`,
      sacCode: p.hsn,
      gstPct: Number(p.gst_pct),
      prices: Object.fromEntries(branchIds.map((b) => [b, p.selling_price_paise])),
    })),
  ];

  // Clinic consumables (syringes, gauze, cannulas…): billed as a plain line when the patient is charged
  // for them. No stock is taken here; the treatment record already took what was used.
  const consumables: CatalogItem[] = (internal ?? []).map((p) => ({
    kind: "other" as const,
    id: p.id,
    name: [p.name, p.strength].filter(Boolean).join(" ") + ` (${p.unit})`,
    sacCode: p.hsn,
    gstPct: Number(p.gst_pct),
    prices: Object.fromEntries(branchIds.map((b) => [b, p.selling_price_paise || p.cost_paise || 0])),
    consumable: true,
  }));

  return {
    catalog,
    consumables,
    products: products ?? [],
    staff: (staff ?? []).map((s) => ({ id: s.id, name: s.full_name, role: s.role_key })),
    roundToRupee: setting?.value !== false,
  };
}
