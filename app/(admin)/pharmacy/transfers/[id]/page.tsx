import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/utils";
import { TransferActions } from "../../widgets";

export const metadata: Metadata = { title: "Stock transfer" };

export default async function TransferPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("pharmacy", "view");
  const { id } = await params;
  const supabase = await createClient();
  const { data: t } = await supabase
    .from("stock_transfers")
    .select(
      "id, number, status, notes, requested_at, dispatched_at, received_at, from_branch_id, to_branch_id, from:branches!stock_transfers_from_branch_id_fkey(name), to:branches!stock_transfers_to_branch_id_fkey(name), requester:staff_profiles!stock_transfers_requested_by_fkey(full_name), dispatcher:staff_profiles!stock_transfers_dispatched_by_fkey(full_name), receiver:staff_profiles!stock_transfers_received_by_fkey(full_name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!t) notFound();
  const [{ data: requested }, { data: lines }] = await Promise.all([
    supabase.from("stock_transfer_items").select("product_id, qty, products(name, unit)").eq("transfer_id", t.id),
    supabase.from("stock_transfer_lines").select("id, qty_dispatched, qty_received, discrepancy_note, products(name, unit), product_batches!stock_transfer_lines_batch_id_fkey(batch_no, expiry)").eq("transfer_id", t.id),
  ]);
  const mine = new Set(ctx.branches.map((b) => b.id));
  const name = (x: unknown) => (x as { name: string } | null)?.name ?? "";
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow={`Stock transfer · ${name(t.from)} → ${name(t.to)}`}
        title={t.number}
        actions={
          <Link href="/pharmacy?tab=transfers" className="text-sm font-semibold text-peacock hover:underline">
            ← Transfers
          </Link>
        }
      />
      <Card className="mb-5 flex flex-wrap items-center gap-3 p-5 text-sm">
        <Badge tone={t.status === "received" ? "success" : t.status === "dispatched" ? "info" : t.status === "cancelled" ? "neutral" : "warning"}>{t.status === "dispatched" ? "in transit" : t.status}</Badge>
        <span className="text-text-muted">
          Requested {formatDateTime(t.requested_at)} by {(t.requester as { full_name: string } | null)?.full_name ?? "—"}
          {t.dispatched_at ? ` · sent ${formatDateTime(t.dispatched_at)} by ${(t.dispatcher as { full_name: string } | null)?.full_name}` : ""}
          {t.received_at ? ` · received ${formatDateTime(t.received_at)} by ${(t.receiver as { full_name: string } | null)?.full_name}` : ""}
        </span>
        {t.notes && <p className="w-full">{t.notes}</p>}
      </Card>
      {(lines ?? []).length > 0 && (
        <Card className="mb-5">
          <CardHeader title="Sent" />
          <ul className="divide-y divide-border">
            {(lines ?? []).map((l) => {
              const b = l.product_batches as { batch_no: string; expiry: string | null } | null;
              const p = l.products as { name: string; unit: string } | null;
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-3 px-5 py-2 text-sm">
                  <span className="flex-1">
                    <span className="font-semibold">{p?.name}</span>
                    <span className="text-text-muted">
                      {b?.batch_no && b.batch_no !== "-" ? ` · batch ${b.batch_no}` : ""}
                      {b?.expiry ? ` · exp ${formatDate(b.expiry)}` : ""}
                    </span>
                  </span>
                  <span className="tabular-nums">
                    {Number(l.qty_dispatched)} {p?.unit} sent{l.qty_received != null ? ` · ${Number(l.qty_received)} received` : ""}
                  </span>
                  {l.discrepancy_note && <span className="w-full text-xs text-destructive">Short: {l.discrepancy_note}</span>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      {(t.status === "requested" || t.status === "dispatched") && can(ctx, "pharmacy", "create") && (
        <Card>
          <CardHeader title={t.status === "requested" ? "Requested" : "Receive"} />
          <div className="p-5">
            {t.status === "requested" && (
              <ul className="mb-3 text-sm">
                {(requested ?? []).map((r) => (
                  <li key={r.product_id}>
                    {(r.products as { name: string } | null)?.name} — {Number(r.qty)} {(r.products as { unit: string } | null)?.unit}
                  </li>
                ))}
              </ul>
            )}
            <TransferActions
              transfer={{ id: t.id, status: t.status, fromBranch: t.from_branch_id, toBranch: t.to_branch_id, toName: (t.to as { name: string } | null)?.name ?? "the receiving branch" }}
              requested={(requested ?? []).map((r) => ({ productId: r.product_id, product: (r.products as { name: string } | null)?.name ?? "", qty: Number(r.qty) }))}
              lines={(lines ?? []).map((l) => ({
                id: l.id,
                product: (l.products as { name: string } | null)?.name ?? "",
                batch: (l.product_batches as { batch_no: string } | null)?.batch_no ?? "-",
                qty: Number(l.qty_dispatched),
              }))}
              canDispatch={mine.has(t.from_branch_id) && can(ctx, "pharmacy", "edit")}
              canReceive={mine.has(t.to_branch_id)}
            />
          </div>
        </Card>
      )}
    </div>
  );
}
