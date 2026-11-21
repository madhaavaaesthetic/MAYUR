import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/utils";
import { PurchaseOrderActions, PurchaseOrderForm, ReceiveForm, type ProductOpt } from "../../widgets";

export const metadata: Metadata = { title: "Purchase order" };

export default async function PurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("pharmacy", "view");
  const { id } = await params;
  const supabase = await createClient();
  const { data: po } = await supabase
    .from("purchase_orders")
    .select("id, number, status, order_date, expected_date, notes, total_paise, revision, branch_id, vendor_id, created_by, approved_at, vendors(name), creator:staff_profiles!purchase_orders_created_by_fkey(full_name), approver:staff_profiles!purchase_orders_approved_by_fkey(full_name)")
    .eq("id", id)
    .maybeSingle();
  if (!po) notFound();
  const [{ data: items }, { data: products }, { data: vendors }, { data: grns }] = await Promise.all([
    supabase.from("po_items").select("id, product_id, qty, received_qty, rate_paise, gst_pct, products(name, strength, unit)").eq("po_id", po.id).eq("revision", po.revision).order("sort"),
    supabase.from("products").select("id, name, strength, unit, gst_pct, cost_paise, mrp_paise, batch_tracked, storage_note").eq("is_active", true).order("name"),
    supabase.from("vendors").select("id, name").order("name"),
    supabase.from("grns").select("id, number, created_at, total_paise, vendor_invoice_no").eq("po_id", po.id).order("created_at"),
  ]);
  const productOpts: ProductOpt[] = (products ?? []).map((p) => ({ id: p.id, name: [p.name, p.strength].filter(Boolean).join(" "), unit: p.unit, gstPct: Number(p.gst_pct), costPaise: p.cost_paise, mrpPaise: p.mrp_paise, batchTracked: p.batch_tracked, storageNote: p.storage_note }));
  const lines = items ?? [];
  const canEdit = can(ctx, "pharmacy", "edit");
  const canApprove = can(ctx, "pharmacy", "approve") && (po.created_by !== ctx.staff.id || ctx.isSuperAdmin);
  const receivable = (po.status === "sent" || po.status === "partial") && can(ctx, "pharmacy", "create");
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        eyebrow={`Purchase order · ${(po.vendors as { name: string } | null)?.name ?? ""}`}
        title={po.number}
        actions={
          <Link href="/pharmacy?tab=purchases" className="text-sm font-semibold text-peacock hover:underline">
            ← Purchases
          </Link>
        }
      />
      <Card className="mb-5 flex flex-wrap items-center gap-4 p-5 text-sm">
        <Badge tone={po.status === "closed" ? "success" : po.status === "cancelled" ? "danger" : "info"}>{po.status}</Badge>
        <span>Ordered {formatDate(po.order_date)}{po.expected_date ? ` · expected ${formatDate(po.expected_date)}` : ""}</span>
        <span className="text-text-muted">
          Raised by {(po.creator as { full_name: string } | null)?.full_name}
          {po.approved_at ? ` · approved by ${(po.approver as { full_name: string } | null)?.full_name} ${formatDateTime(po.approved_at)}` : " · not approved yet"}
        </span>
        <span className="ml-auto font-semibold tabular-nums">{formatINR(po.total_paise)}</span>
        <div className="w-full">
          <PurchaseOrderActions poId={po.id} status={po.status} approved={!!po.approved_at} canApprove={canApprove} canEdit={canEdit} />
          {po.status === "draft" && !po.approved_at && !canApprove && <p className="mt-1 text-xs text-text-muted">Waiting for approval by the Center Head (someone other than the person who raised it).</p>}
        </div>
      </Card>

      <Card className="mb-5">
        <CardHeader title="Items" />
        <ul className="divide-y divide-border">
          {lines.map((l) => {
            const p = l.products as { name: string; strength: string | null; unit: string } | null;
            return (
              <li key={l.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <span className="flex-1 font-semibold">{[p?.name, p?.strength].filter(Boolean).join(" ")}</span>
                <span className="tabular-nums">
                  {Number(l.received_qty)} / {Number(l.qty)} {p?.unit} received
                </span>
                <span className="w-28 text-right tabular-nums text-text-muted">{formatINR(l.rate_paise)} + {Number(l.gst_pct)}%</span>
              </li>
            );
          })}
        </ul>
      </Card>

      {po.status === "draft" && canEdit && (
        <Card className="mb-5">
          <CardHeader title="Edit draft" eyebrow="Saving changes clears an earlier approval" />
          <div className="p-5">
            <PurchaseOrderForm
              branchId={po.branch_id}
              vendors={(vendors ?? []).map((v) => ({ id: v.id, name: v.name }))}
              products={productOpts}
              initial={{
                poId: po.id,
                vendorId: po.vendor_id,
                expected: po.expected_date ?? "",
                notes: po.notes ?? "",
                rows: lines.map((l) => ({ productId: l.product_id, qty: String(Number(l.qty)), rate: String(l.rate_paise / 100), gst: String(Number(l.gst_pct)) })),
              }}
            />
          </div>
        </Card>
      )}

      {receivable && (
        <Card className="mb-5">
          <CardHeader title="Receive goods" eyebrow="Enter what actually arrived, with batch and expiry" />
          <div className="p-5">
            <ReceiveForm
              branchId={po.branch_id}
              poId={po.id}
              vendorId={po.vendor_id}
              vendors={(vendors ?? []).map((v) => ({ id: v.id, name: v.name }))}
              products={productOpts}
              initialRows={lines
                .filter((l) => Number(l.received_qty) < Number(l.qty))
                .map((l) => {
                  const p = productOpts.find((x) => x.id === l.product_id);
                  return {
                    productId: l.product_id,
                    poItemId: l.id,
                    batchNo: "",
                    expiry: "",
                    qty: String(Number(l.qty) - Number(l.received_qty)),
                    freeQty: "",
                    cost: String(l.rate_paise / 100),
                    gst: String(Number(l.gst_pct)),
                    mrp: p?.mrpPaise != null ? String(p.mrpPaise / 100) : "",
                  };
                })}
            />
          </div>
        </Card>
      )}

      {(grns ?? []).length > 0 && (
        <Card>
          <CardHeader title="Receipts against this order" />
          <ul className="divide-y divide-border">
            {(grns ?? []).map((g) => (
              <li key={g.id} className="flex justify-between px-5 py-2 text-sm">
                <span>
                  <span className="font-mono text-xs">{g.number}</span> · {formatDateTime(g.created_at)}
                  {g.vendor_invoice_no ? ` · bill ${g.vendor_invoice_no}` : ""}
                </span>
                <span className="tabular-nums">{formatINR(g.total_paise)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
