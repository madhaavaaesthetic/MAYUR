import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { zonedToday } from "@/lib/time";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { BranchStockSettings, ProductForm } from "../../widgets";
import { BackLink } from "@/components/ui/back-link";
import { RestoreProductButton } from "../../product-list";

export const metadata: Metadata = { title: "Product" };

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("pharmacy", "view");
  const { id } = await params;
  const branch = ctx.activeBranch ?? ctx.branches.find((b) => b.id === ctx.staff.homeBranchId) ?? ctx.branches[0]!;
  const supabase = await createClient();
  const [{ data: p }, { data: cats }, { data: batches }, { data: settings }, { data: ledger }, { data: vendorPrices }] = await Promise.all([
    supabase.from("products").select("*, product_categories(name)").eq("id", id).maybeSingle(),
    supabase.from("product_categories").select("id, name").order("sort"),
    supabase.from("product_batches").select("id, batch_no, expiry, qty_on_hand, cost_paise, mrp_paise, received_at").eq("product_id", id).eq("branch_id", branch.id).order("expiry"),
    supabase.from("product_branch_settings").select("reorder_level, rack").eq("product_id", id).eq("branch_id", branch.id).maybeSingle(),
    supabase.from("stock_ledger").select("id, movement, qty, created_at, note, product_batches(batch_no), staff_profiles(full_name)").eq("product_id", id).eq("branch_id", branch.id).order("created_at", { ascending: false }).limit(60),
    supabase.from("grn_items").select("cost_paise, qty, grns(created_at, vendors(name))").eq("product_id", id).order("id", { ascending: false }).limit(10),
  ]);
  if (!p) notFound();
  const today = zonedToday("Asia/Kolkata");
  const onHand = (batches ?? []).reduce((s, b) => s + Number(b.qty_on_hand), 0);
  const archived = Boolean(p.archived_at);
  const edit = can(ctx, "pharmacy", "edit") && !archived;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        eyebrow={`${(p.product_categories as { name: string } | null)?.name ?? "Product"} · ${branch.name}`}
        title={[p.name, p.strength].filter(Boolean).join(" ")}
        back={<BackLink href="/pharmacy?tab=products">Products</BackLink>}
      />
      {archived && (
        <Card className="mb-5 flex flex-wrap items-center gap-3 border-destructive/40 p-4 text-sm">
          <p className="min-w-0 flex-1">
            <span className="font-semibold text-destructive">Deleted {formatDateTime(p.archived_at!)}.</span> It is hidden from the product list and every picker; its stock and
            bill history below is kept.
          </p>
          {can(ctx, "pharmacy", "delete") && <RestoreProductButton id={p.id} />}
        </Card>
      )}
      <Card className="mb-5 p-5">
        <div className="flex flex-wrap items-start gap-4 text-sm">
          <dl className="grid flex-1 gap-3 sm:grid-cols-4">
            {[
              ["In stock here", `${onHand} ${p.unit}`],
              ["Selling price", formatINR(p.selling_price_paise)],
              ["MRP", p.mrp_paise != null ? formatINR(p.mrp_paise) : "—"],
              ["Last cost", formatINR(p.cost_paise)],
              ["GST · HSN", `${Number(p.gst_pct)}% · ${p.hsn ?? "—"}`],
              ["Salt", p.generic_name ?? "—"],
              ["Storage", p.storage_note ?? "—"],
              ["Batches", p.batch_tracked ? "Tracked with expiry" : "Not batch-tracked"],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-xs text-text-muted">{k}</dt>
                <dd className="mt-0.5">{v}</dd>
              </div>
            ))}
          </dl>
          {edit && (
            <ProductForm
              label="Edit"
              categories={(cats ?? []).map((c) => ({ id: c.id, name: c.name }))}
              initial={{
                id: p.id, name: p.name, genericName: p.generic_name ?? "", strength: p.strength ?? "", sku: p.sku ?? "", barcode: p.barcode ?? "", categoryId: p.category_id ?? "",
                kind: p.kind as "rx" | "otc" | "consumable", purpose: p.purpose as "resale" | "internal" | "both", unit: p.unit, packSize: String(Number(p.pack_size)), hsn: p.hsn ?? "",
                gstPct: String(Number(p.gst_pct)), mrp: p.mrp_paise != null ? String(p.mrp_paise / 100) : "", sellingPrice: String(p.selling_price_paise / 100), batchTracked: p.batch_tracked,
                reorderLevel: String(Number(p.default_reorder_level)), storageNote: p.storage_note ?? "", isActive: p.is_active,
              }}
            />
          )}
        </div>
        {edit && (
          <div className="mt-4 border-t border-border pt-4">
            <BranchStockSettings productId={p.id} branchId={branch.id} reorder={String(Number(settings?.reorder_level ?? p.default_reorder_level))} rack={settings?.rack ?? ""} />
          </div>
        )}
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Batches here" eyebrow="Sold and used earliest expiry first" />
          <ul className="divide-y divide-border">
            {(batches ?? []).filter((b) => Number(b.qty_on_hand) > 0).map((b) => (
              <li key={b.id} className="flex items-center gap-3 px-5 py-2 text-sm">
                <span className="flex-1">
                  {b.batch_no === "-" ? "No batch" : `Batch ${b.batch_no}`}
                  <span className="block text-xs text-text-muted">received {formatDate(b.received_at)} · cost {formatINR(b.cost_paise)}</span>
                </span>
                {b.expiry && <span className={cn("text-xs", b.expiry < today ? "font-semibold text-destructive" : "text-text-muted")}>exp {formatDate(b.expiry)}</span>}
                {b.expiry && b.expiry < today && <Badge tone="danger">Expired</Badge>}
                <span className="w-16 text-right font-semibold tabular-nums">{Number(b.qty_on_hand)}</span>
              </li>
            ))}
          </ul>
          {(vendorPrices ?? []).length > 0 && (
            <div className="border-t border-border px-5 py-3">
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-muted">Purchase price history</p>
              {(vendorPrices ?? []).map((v, i) => {
                const g = v.grns as { created_at: string; vendors: { name: string } | null } | null;
                return (
                  <p key={i} className="text-sm">
                    {formatINR(v.cost_paise)} · {g?.vendors?.name ?? "—"} · {g ? formatDate(g.created_at) : ""}
                  </p>
                );
              })}
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="Movements here" />
          <ul className="divide-y divide-border">
            {(ledger ?? []).map((l) => (
              <li key={l.id} className="flex items-center gap-3 px-5 py-2 text-sm">
                <span className="flex-1">
                  {l.movement.replace("_", " ")}
                  <span className="block text-xs text-text-muted">
                    {formatDateTime(l.created_at)} · {(l.staff_profiles as { full_name: string } | null)?.full_name ?? "—"}
                  </span>
                </span>
                <span className={cn("font-semibold tabular-nums", Number(l.qty) < 0 ? "text-destructive" : "text-status-completed")}>
                  {Number(l.qty) > 0 ? "+" : ""}
                  {Number(l.qty)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
