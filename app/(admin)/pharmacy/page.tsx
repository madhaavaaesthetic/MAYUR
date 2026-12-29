import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { can, requirePermission } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { zonedToday } from "@/lib/time";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { OnlineOrdersTab, OnlineShopTab } from "./shop-tabs";
import { EMPTY_PRODUCT, EMPTY_VENDOR } from "@/lib/pharmacy-forms";
import { ProductList, RestoreProductButton, type ProductExpiry } from "./product-list";
import { AdjustForm, IssueStockForm, ProductForm, PurchaseOrderForm, ReceiveForm, StockRequestActions, TransferForm, VendorForm, type ProductOpt } from "./widgets";

export const metadata: Metadata = { title: "Pharmacy & stock" };

const TABS = [
  { key: "stock", label: "Stock" },
  { key: "alerts", label: "Alerts" },
  { key: "dispense", label: "Dispense Rx" },
  { key: "purchases", label: "Purchases" },
  { key: "transfers", label: "Transfers" },
  { key: "adjust", label: "Count & write-off" },
  { key: "requests", label: "Requests" },
  { key: "products", label: "Products" },
  { key: "vendors", label: "Vendors" },
  { key: "ledger", label: "Stock register" },
  { key: "orders", label: "Online orders" },
  { key: "shop", label: "Online shop" },
] as const;
const PO_TONE: Record<string, "neutral" | "warning" | "info" | "success" | "danger"> = { draft: "neutral", sent: "info", partial: "warning", closed: "success", cancelled: "danger" };
const MOVEMENT: Record<string, string> = {
  opening: "Opening", purchase: "Received", sale: "Sold", sale_return: "Sale returned", consumption: "Used in treatment", internal_issue: "Issued", transfer_out: "Sent to branch",
  transfer_in: "Received from branch", writeoff: "Written off", adjustment: "Count / correction",
};
const qty = (n: number | string | null | undefined) => Number(n ?? 0).toLocaleString("en-IN", { maximumFractionDigits: 3 });

/** M5 inventory & pharmacy (PRD §6.9, SOP 7): stock by branch, alerts, Rx dispensing, POs → receipt, transfers, counts, requests, masters, ledger. */
export default async function PharmacyPage({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string; receive?: string; send?: string }> }) {
  const ctx = await requirePermission("pharmacy", "view");
  const sp = await searchParams;
  const current = TABS.find((t) => t.key === sp.tab) ?? TABS[0];
  const branch = ctx.activeBranch ?? ctx.branches.find((b) => b.id === ctx.staff.homeBranchId) ?? ctx.branches[0];
  if (!branch) return <EmptyState title="No branch" />;
  const supabase = await createClient();
  const edit = can(ctx, "pharmacy", "edit");
  const create = can(ctx, "pharmacy", "create");
  const { data: productRows } = await supabase
    .from("products")
    .select("id, name, strength, unit, gst_pct, cost_paise, mrp_paise, batch_tracked, storage_note, is_active, kind, purpose, generic_name, sku, barcode, category_id, pack_size, hsn, selling_price_paise, default_reorder_level, product_categories(name), archived_at")
    .order("name");
  const liveRows = (productRows ?? []).filter((p) => !p.archived_at);
  // Products are shared by every branch: with "All branches" picked, expiry covers all of them (labelled by branch).
  const expiryBranches = ctx.activeBranch ? [ctx.activeBranch] : ctx.branches;
  const expiryByProduct = current.key === "products" ? await branchExpiry(expiryBranches) : new Map<string, ProductExpiry>();
  const canDelete = can(ctx, "pharmacy", "delete");
  const products: ProductOpt[] = liveRows
    .filter((p) => p.is_active)
    .map((p) => ({ id: p.id, name: [p.name, p.strength].filter(Boolean).join(" "), unit: p.unit, gstPct: Number(p.gst_pct), costPaise: p.cost_paise, mrpPaise: p.mrp_paise, batchTracked: p.batch_tracked, storageNote: p.storage_note }));

  return (
    <>
      <PageHeader eyebrow={`Pharmacy & stock · ${branch.name}`} title="Inventory" actions={can(ctx, "billing", "create") && <Link href="/billing/new" className={buttonClass("primary", "sm")}>Sell products</Link>} />
      {!ctx.activeBranch && ctx.branches.length > 1 && <p className="-mt-3 mb-4 text-sm text-text-muted">{current.key === "products" ? "Products are shared by all branches; expiry shows the earliest batch in any branch. Pick a branch in the top bar to see only that one." : `Showing ${branch.name}. Pick a branch in the top bar to see another.`}</p>}
      <nav className="mb-5 flex flex-wrap gap-x-1 border-b border-border" aria-label="Inventory">
        {TABS.map((t) => (
          <Link key={t.key} href={`/pharmacy?tab=${t.key}`} className={cn("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold", current.key === t.key ? "border-primary text-text" : "border-transparent text-text-muted hover:text-text")}>
            {t.label}
          </Link>
        ))}
      </nav>

      {current.key === "stock" && <StockTab branchId={branch.id} q={sp.q ?? ""} canTransfer={create && edit} />}
      {current.key === "alerts" && <AlertsTab branchId={branch.id} />}
      {current.key === "dispense" && <DispenseTab branchId={branch.id} canSell={can(ctx, "billing", "create")} />}
      {current.key === "purchases" && <PurchasesTab branchId={branch.id} products={products} canCreate={create} receive={sp.receive === "1"} />}
      {current.key === "transfers" && (
        <TransfersTab
          branchId={branch.id}
          myBranches={ctx.branches.map((b) => ({ id: b.id, name: b.name }))}
          branches={await allBranches()}
          products={products}
          canCreate={create}
          send={sp.send && products.some((p) => p.id === sp.send) ? sp.send : null}
        />
      )}
      {current.key === "adjust" && <AdjustTab branchId={branch.id} products={products} canEdit={edit} canAdjust={can(ctx, "pharmacy", "approve")} />}
      {current.key === "requests" && <RequestsTab branchId={branch.id} canHandle={edit} products={products} />}
      {current.key === "products" && (
        <Card>
          <CardHeader
            title={`${liveRows.length} ${liveRows.length === 1 ? "product" : "products"}`}
            actions={edit && <ProductForm initial={EMPTY_PRODUCT} categories={await categories()} label="Add product" />}
          />
          <ProductList
            canDelete={canDelete}
            today={zonedToday("Asia/Kolkata")}
            allBranches={expiryBranches.length > 1}
            rows={liveRows.map((p) => ({
              id: p.id,
              name: [p.name, p.strength].filter(Boolean).join(" "),
              active: p.is_active,
              expiry: expiryByProduct.get(p.id),
              detail: `${(p.product_categories as { name: string } | null)?.name ?? "No category"} · ${p.kind === "rx" ? "Rx" : p.kind === "otc" ? "OTC" : "Consumable"} · ${p.unit} · GST ${Number(p.gst_pct)}% · sells at ${formatINR(p.selling_price_paise)}`,
            }))}
          />
          {canDelete && liveRows.length !== (productRows ?? []).length && (
            <details className="border-t border-border">
              <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-text-muted hover:text-text">
                Deleted products ({(productRows ?? []).length - liveRows.length}): kept for stock and bill history
              </summary>
              <ul className="divide-y divide-border border-t border-border">
                {(productRows ?? [])
                  .filter((p) => p.archived_at)
                  .map((p) => (
                    <li key={p.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                      <Link href={`/pharmacy/products/${p.id}`} className="min-w-0 flex-1 text-text-muted hover:underline">
                        {[p.name, p.strength].filter(Boolean).join(" ")}
                        <span className="block text-xs">Deleted {formatDateTime(p.archived_at!)}</span>
                      </Link>
                      <RestoreProductButton id={p.id} />
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </Card>
      )}
      {current.key === "vendors" && <VendorsTab canEdit={edit} />}
      {current.key === "ledger" && <LedgerTab branchId={branch.id} />}
      {current.key === "orders" && <OnlineOrdersTab branchId={branch.id} canBill={can(ctx, "billing", "create")} />}
      {current.key === "shop" && <OnlineShopTab canEdit={edit} />}
    </>
  );
}

/**
 * Per product across the given branches: earliest recorded expiry of stock on hand (and its branch code when
 * more than one branch is shown), and whether some of that stock has no expiry recorded.
 */
async function branchExpiry(branches: { id: string; code: string }[]) {
  const supabase = await createClient();
  const code = new Map(branches.map((b) => [b.id, b.code]));
  const { data } = await supabase.from("product_batches").select("product_id, branch_id, expiry").in("branch_id", [...code.keys()]).gt("qty_on_hand", 0);
  const map = new Map<string, ProductExpiry>();
  for (const b of data ?? []) {
    const e = map.get(b.product_id) ?? { next: null, missing: false, inStock: true, branch: null };
    if (!b.expiry) e.missing = true;
    else if (!e.next || b.expiry < e.next) (e.next = b.expiry), (e.branch = branches.length > 1 ? (code.get(b.branch_id) ?? null) : null);
    map.set(b.product_id, e);
  }
  return map;
}

async function categories() {
  const supabase = await createClient();
  const { data } = await supabase.from("product_categories").select("id, name").order("sort");
  return (data ?? []).map((c) => ({ id: c.id, name: c.name }));
}

async function StockTab({ branchId, q, canTransfer }: { branchId: string; q: string; canTransfer: boolean }) {
  const supabase = await createClient();
  const today = zonedToday("Asia/Kolkata");
  const { data } = await supabase.from("stock_alerts").select("product_id, name, unit, on_hand, reorder_level, expired_qty, expiring_qty, next_expiry, low").eq("branch_id", branchId).order("name");
  const { data: value } = await supabase.from("stock_levels").select("value_paise").eq("branch_id", branchId);
  const rows = (data ?? []).filter((r) => !q || r.name!.toLowerCase().includes(q.toLowerCase()));
  const total = (value ?? []).reduce((s, v) => s + Number(v.value_paise ?? 0), 0);
  return (
    <Card>
      <CardHeader
        title={`${rows.length} ${rows.length === 1 ? "product" : "products"} in stock`}
        eyebrow={`Stock value at cost ${formatINR(Math.round(total))}`}
        actions={
          <form action="/pharmacy" className="flex gap-2">
            <input type="hidden" name="tab" value="stock" />
            <input name="q" defaultValue={q} placeholder="Search product" className="h-9 rounded-[var(--radius-control)] border border-border bg-shell px-3 text-sm" />
          </form>
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-surface-sunken text-left text-xs text-text-muted">
            <tr>
              {["Product", "In stock", "Minimum", "Next expiry", "Expiring ≤90 days", "Expired", ""].map((h) => (
                <th key={h} className="px-4 py-2 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.product_id} className="border-t border-border">
                <td className="px-4 py-2">
                  <Link href={`/pharmacy/products/${r.product_id}`} className="font-semibold hover:underline">
                    {r.name}
                  </Link>
                </td>
                <td className={cn("px-4 py-2 tabular-nums", r.low && "font-semibold text-destructive")}>
                  {qty(Number(r.on_hand) - Number(r.expired_qty))} {r.unit}
                </td>
                <td className="px-4 py-2 tabular-nums text-text-muted">{Number(r.reorder_level) > 0 ? qty(r.reorder_level) : "—"}</td>
                <td className={cn("px-4 py-2", r.next_expiry && r.next_expiry < today && "text-destructive")}>{r.next_expiry ? formatDate(r.next_expiry) : Number(r.on_hand) > 0 && !Number(r.expired_qty) ? <span className="text-text-muted">Not recorded</span> : "—"}</td>
                <td className="px-4 py-2 tabular-nums">{Number(r.expiring_qty) > 0 ? qty(r.expiring_qty) : "—"}</td>
                <td className={cn("px-4 py-2 tabular-nums", Number(r.expired_qty) > 0 && "font-semibold text-destructive")}>{Number(r.expired_qty) > 0 ? qty(r.expired_qty) : "—"}</td>
                <td className="px-4 py-2">
                  <span className="flex items-center justify-end gap-2">
                    {r.low && <Badge tone="danger">Below minimum</Badge>}
                    {canTransfer && Number(r.on_hand) - Number(r.expired_qty) > 0 && (
                      <Link href={`/pharmacy?tab=transfers&send=${r.product_id}`} className={buttonClass("secondary", "xs")} title="Send some of this to another clinic">
                        Send to clinic
                      </Link>
                    )}
                  </span>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-text-muted">
                  No stock recorded at this branch yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

async function AlertsTab({ branchId }: { branchId: string }) {
  const supabase = await createClient();
  const { data } = await supabase.from("stock_alerts").select("product_id, name, unit, on_hand, reorder_level, expired_qty, expires_30d, low").eq("branch_id", branchId);
  const rows = data ?? [];
  const group = (title: string, list: typeof rows, line: (r: (typeof rows)[number]) => string, action: string) => (
    <Card>
      <CardHeader title={`${title} (${list.length})`} />
      <ul className="divide-y divide-border">
        {list.map((r) => (
          <li key={r.product_id} className="flex items-center gap-3 px-5 py-2 text-sm">
            <Link href={`/pharmacy/products/${r.product_id}`} className="flex-1 font-semibold hover:underline">
              {r.name}
            </Link>
            <span className="text-text-muted">{line(r)}</span>
          </li>
        ))}
        {!list.length && <li className="px-5 py-3 text-sm text-text-muted">Nothing here.</li>}
      </ul>
      {list.length > 0 && <p className="px-5 pb-3 text-xs text-text-muted">{action}</p>}
    </Card>
  );
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      {group("Below minimum stock", rows.filter((r) => r.low), (r) => `${qty(Number(r.on_hand) - Number(r.expired_qty))} / min ${qty(r.reorder_level)} ${r.unit}`, "Raise a purchase order (Purchases) or ask another branch (Transfers).")}
      {group("Expiring within 30 days", rows.filter((r) => r.expires_30d), (r) => `expires ${formatDate(r.expires_30d!)}`, "Use these first — sales and treatments already take the earliest expiry (FEFO).")}
      {group("Expired stock on the shelf", rows.filter((r) => Number(r.expired_qty) > 0), (r) => `${qty(r.expired_qty)} ${r.unit}`, "Segregate and write off under Count & write-off (SOP 7.3). Expired stock can't be sold or used.")}
    </div>
  );
}

async function DispenseTab({ branchId, canSell }: { branchId: string; canSell: boolean }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("prescriptions")
    .select("id, created_at, items, dispensed_at, dispensed_invoice_id, patients(full_name, code), doctor:staff_profiles!prescriptions_doctor_id_fkey(full_name), invoices!prescriptions_dispensed_invoice_id_fkey(number)")
    .eq("branch_id", branchId)
    .order("created_at", { ascending: false })
    .limit(60);
  const rows = data ?? [];
  return (
    <Card>
      <CardHeader title="Prescriptions to dispense" eyebrow="Open a prescription to bill its medicines; stock is taken earliest-expiry first and the prescription is marked dispensed" />
      <ul className="divide-y divide-border">
        {rows.map((r) => {
          const items = (r.items ?? []) as { drug: string; strength?: string; duration?: string }[];
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {(r.patients as { full_name: string; code: string } | null)?.full_name} <span className="font-normal text-text-muted">· {(r.patients as { code: string } | null)?.code}</span>
                </p>
                <p className="text-xs text-text-muted">
                  {formatDateTime(r.created_at)} · {(r.doctor as { full_name: string } | null)?.full_name ?? "Doctor not recorded"} · {items.map((i) => [i.drug, i.strength].filter(Boolean).join(" ")).join(", ")}
                </p>
              </div>
              {r.dispensed_invoice_id ? (
                <Link href={`/billing/${r.dispensed_invoice_id}`} className="text-xs font-semibold text-status-completed hover:underline">
                  Dispensed · {(r.invoices as { number: string } | null)?.number}
                </Link>
              ) : (
                <>
                  <Link href={`/prescriptions/${r.id}`} className={buttonClass("ghost", "sm")}>
                    View Rx
                  </Link>
                  {canSell && (
                    <Link href={`/billing/new?rx=${r.id}`} className={buttonClass("primary", "sm")}>
                      Dispense &amp; bill
                    </Link>
                  )}
                </>
              )}
            </li>
          );
        })}
        {!rows.length && <li className="px-5 py-4 text-sm text-text-muted">No prescriptions at this branch yet.</li>}
      </ul>
    </Card>
  );
}

async function PurchasesTab({ branchId, products, canCreate, receive }: { branchId: string; products: ProductOpt[]; canCreate: boolean; receive: boolean }) {
  const supabase = await createClient();
  const [{ data: pos }, { data: vendors }, { data: grns }] = await Promise.all([
    supabase.from("purchase_orders").select("id, number, status, order_date, total_paise, approved_at, vendors(name)").eq("branch_id", branchId).order("created_at", { ascending: false }).limit(50),
    supabase.from("vendors").select("id, name").eq("is_active", true).order("name"),
    supabase.from("grns").select("id, number, created_at, total_paise, vendor_invoice_no, vendors(name), purchase_orders(number)").eq("branch_id", branchId).order("created_at", { ascending: false }).limit(20),
  ]);
  const vendorOpts = (vendors ?? []).map((v) => ({ id: v.id, name: v.name }));
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {canCreate && (
        <Card className="lg:col-span-2">
          <CardHeader
            title={receive ? "Receive stock without an order" : "New purchase order"}
            actions={
              <Link href={`/pharmacy?tab=purchases${receive ? "" : "&receive=1"}`} className={buttonClass("secondary", "sm")}>
                {receive ? "Raise an order instead" : "Receive stock without an order"}
              </Link>
            }
          />
          <div className="p-5">
            {receive ? <ReceiveForm branchId={branchId} poId={null} vendorId={null} vendors={vendorOpts} products={products} initialRows={[]} /> : <PurchaseOrderForm branchId={branchId} vendors={vendorOpts} products={products} />}
          </div>
        </Card>
      )}
      <Card>
        <CardHeader title="Purchase orders" />
        <ul className="divide-y divide-border">
          {(pos ?? []).map((p) => (
            <li key={p.id}>
              <Link href={`/pharmacy/purchases/${p.id}`} className="flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-surface-sunken">
                <span className="font-mono text-xs">{p.number}</span>
                <span className="flex-1">{(p.vendors as { name: string } | null)?.name}</span>
                {p.status === "draft" && !p.approved_at && <Badge tone="warning">Needs approval</Badge>}
                <Badge tone={PO_TONE[p.status]}>{p.status}</Badge>
                <span className="tabular-nums text-text-muted">{formatINR(p.total_paise)}</span>
              </Link>
            </li>
          ))}
          {!pos?.length && <li className="px-5 py-3 text-sm text-text-muted">No orders yet.</li>}
        </ul>
      </Card>
      <Card>
        <CardHeader title="Stock received" eyebrow="Goods receipt notes (GRN) for this branch" />
        <ul className="divide-y divide-border">
          {(grns ?? []).map((g) => (
            <li key={g.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
              <span className="font-mono text-xs">{g.number}</span>
              <span className="flex-1">
                {(g.vendors as { name: string } | null)?.name ?? "—"}
                <span className="block text-xs text-text-muted">
                  {formatDateTime(g.created_at)}
                  {(g.purchase_orders as { number: string } | null)?.number ? ` · ${(g.purchase_orders as { number: string }).number}` : " · no order"}
                  {g.vendor_invoice_no ? ` · bill ${g.vendor_invoice_no}` : ""}
                </span>
              </span>
              <span className="tabular-nums">{formatINR(g.total_paise)}</span>
            </li>
          ))}
          {!grns?.length && <li className="px-5 py-3 text-sm text-text-muted">Nothing received yet.</li>}
        </ul>
      </Card>
    </div>
  );
}

async function TransfersTab({
  branchId,
  myBranches,
  branches,
  products,
  canCreate,
  send,
}: {
  branchId: string;
  myBranches: { id: string; name: string }[];
  branches: { id: string; name: string }[];
  products: ProductOpt[];
  canCreate: boolean;
  send: string | null;
}) {
  const supabase = await createClient();
  const [{ data }, { data: levels }] = await Promise.all([
    supabase
      .from("stock_transfers")
      .select("id, number, status, requested_at, dispatched_at, from_branch_id, to_branch_id, from:branches!stock_transfers_from_branch_id_fkey(code), to:branches!stock_transfers_to_branch_id_fkey(code)")
      .or(`from_branch_id.eq.${branchId},to_branch_id.eq.${branchId}`)
      .order("requested_at", { ascending: false })
      .limit(50),
    canCreate ? supabase.from("stock_alerts").select("branch_id, product_id, on_hand, expired_qty").in("branch_id", myBranches.map((b) => b.id)) : Promise.resolve({ data: [] }),
  ]);
  // Usable stock (in stock minus expired) at each of the user's clinics: what can be sent.
  const stock: Record<string, Record<string, number>> = {};
  for (const l of (levels ?? []) as { branch_id: string | null; product_id: string | null; on_hand: number | null; expired_qty: number | null }[]) {
    const usable = Number(l.on_hand ?? 0) - Number(l.expired_qty ?? 0);
    if (l.branch_id && l.product_id && usable > 0) (stock[l.branch_id] ??= {})[l.product_id] = Math.round(usable * 1000) / 1000;
  }
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
      {canCreate && (
        <Card className="self-start">
          <CardHeader title="Transfer stock between clinics" />
          <div className="p-5">
            <TransferForm key={send ?? ""} branchId={branchId} myBranches={myBranches} branches={branches} products={products} stock={stock} initialSend={send} />
          </div>
        </Card>
      )}
      <Card>
        <CardHeader title="Transfers" eyebrow="Stock is 'in transit' from dispatch until the other branch receives it" />
        <ul className="divide-y divide-border">
          {(data ?? []).map((t) => (
            <li key={t.id}>
              <Link href={`/pharmacy/transfers/${t.id}`} className="flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-surface-sunken">
                <span className="font-mono text-xs">{t.number}</span>
                <span className="flex-1">
                  {(t.from as { code: string } | null)?.code} → {(t.to as { code: string } | null)?.code}
                  <span className="block text-xs text-text-muted">{formatDateTime(t.dispatched_at ?? t.requested_at)}</span>
                </span>
                <Badge tone={t.status === "received" ? "success" : t.status === "dispatched" ? "info" : t.status === "cancelled" ? "neutral" : "warning"}>
                  {t.status === "dispatched" ? "in transit" : t.status}
                </Badge>
              </Link>
            </li>
          ))}
          {!data?.length && <li className="px-5 py-3 text-sm text-text-muted">No transfers yet.</li>}
        </ul>
      </Card>
    </div>
  );
}

async function AdjustTab({ branchId, products, canEdit, canAdjust }: { branchId: string; products: ProductOpt[]; canEdit: boolean; canAdjust: boolean }) {
  const supabase = await createClient();
  const [{ data: batches }, { data: recent }] = await Promise.all([
    supabase.from("product_batches").select("id, product_id, batch_no, expiry, qty_on_hand, products(name, unit)").eq("branch_id", branchId).gt("qty_on_hand", 0).order("expiry"),
    supabase.from("stock_adjustments").select("id, number, kind, reason, created_at, staff_profiles(full_name), stock_adjustment_items(qty_delta, system_qty, counted_qty)").eq("branch_id", branchId).order("created_at", { ascending: false }).limit(20),
  ]);
  const KIND = { opening: "Opening stock", stock_take: "Stock take", writeoff: "Write-off", adjustment: "Correction" } as const;
  return (
    <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
      <Card>
        <CardHeader title="Opening stock, stock take, write-off" eyebrow="Weekly inventory review: count, record expiry, segregate expired stock (SOP 7.3)" />
        <div className="p-5">
          {canEdit ? (
            <AdjustForm
              branchId={branchId}
              products={products}
              canAdjust={canAdjust}
              batches={(batches ?? []).map((b) => ({
                id: b.id,
                productId: b.product_id,
                onHand: Number(b.qty_on_hand),
                label: `${(b.products as { name: string } | null)?.name} · ${b.batch_no === "-" ? "no batch" : `batch ${b.batch_no}`}${b.expiry ? ` · exp ${formatDate(b.expiry)}` : ""}`,
              }))}
            />
          ) : (
            <p className="text-sm text-text-muted">The inventory in-charge records counts and write-offs.</p>
          )}
        </div>
      </Card>
      <Card>
        <CardHeader title="Recent" />
        <ul className="divide-y divide-border">
          {(recent ?? []).map((a) => {
            const items = (a.stock_adjustment_items ?? []) as { qty_delta: number }[];
            const net = items.reduce((s, i) => s + Number(i.qty_delta), 0);
            return (
              <li key={a.id} className="px-5 py-2.5 text-sm">
                <span className="font-semibold">{KIND[a.kind as keyof typeof KIND]}</span> · {a.number}
                <span className="block text-xs text-text-muted">
                  {formatDateTime(a.created_at)} · {(a.staff_profiles as { full_name: string } | null)?.full_name} · {items.length} line(s) · net {net > 0 ? "+" : ""}
                  {qty(net)}
                  {a.reason ? ` · ${a.reason}` : ""}
                </span>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}

async function RequestsTab({ branchId, canHandle, products }: { branchId: string; canHandle: boolean; products: ProductOpt[] }) {
  const supabase = await createClient();
  const [{ data: staffRows }, { data: roomRows }, { data: issues }] = await Promise.all([
    supabase.from("staff_profiles").select("id, full_name").eq("is_active", true).order("full_name"),
    supabase.from("rooms").select("id, name").eq("branch_id", branchId).eq("is_active", true).order("name"),
    supabase.from("stock_issues").select("id, number, items, note, created_at, to:staff_profiles!stock_issues_issued_to_fkey(full_name), rooms(name)").eq("branch_id", branchId).order("created_at", { ascending: false }).limit(15),
  ]);
  const staff = (staffRows ?? []).map((x) => ({ id: x.id, name: x.full_name }));
  const rooms = (roomRows ?? []).map((x) => ({ id: x.id, name: x.name }));
  const pname = new Map(products.map((p) => [p.id, p.name]));
  const { data } = await supabase
    .from("stock_requests")
    .select("id, items, notes, status, handled_note, created_at, requested_by, requester:staff_profiles!stock_requests_requested_by_fkey(full_name)")
    .eq("branch_id", branchId)
    .order("created_at", { ascending: false })
    .limit(50);
  return (
    <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]">
    <Card>
      <CardHeader title="Stock requests from staff" eyebrow="Raised from Operations → Issues & requests (SOP 7.2: stock requirement)" />
      <ul className="divide-y divide-border">
        {(data ?? []).map((r) => (
          <li key={r.id} className="px-5 py-3 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={r.status === "open" ? "warning" : r.status === "rejected" ? "danger" : "success"}>{r.status}</Badge>
              <span className="font-semibold">{(r.requester as { full_name: string } | null)?.full_name}</span>
              <span className="text-text-muted">· {formatDateTime(r.created_at)}</span>
            </div>
            <p className="mt-1">{(r.items as { name: string; qty: string; note?: string }[]).map((x) => `${x.name}${x.qty ? ` ×${x.qty}` : ""}${x.note ? ` (${x.note})` : ""}`).join(", ")}</p>
            {r.notes && <p className="text-xs text-text-muted">{r.notes}</p>}
            {r.handled_note && <p className="text-xs text-text-muted">Reply: {r.handled_note}</p>}
            {r.status === "open" && canHandle && <StockRequestActions id={r.id} branchId={branchId} products={products} staff={staff} rooms={rooms} requesterId={r.requested_by} />}
          </li>
        ))}
        {!data?.length && <li className="px-5 py-3 text-sm text-text-muted">No requests.</li>}
      </ul>
    </Card>
    <div className="flex flex-col gap-5">
      {canHandle && (
        <Card>
          <CardHeader title="Issue stock to a person or room" eyebrow="Recorded in the stock register (SOP: record stock issued)" />
          <div className="p-5">
            <IssueStockForm branchId={branchId} products={products} staff={staff} rooms={rooms} />
          </div>
        </Card>
      )}
      <Card>
        <CardHeader title="Recent issues" />
        <ul className="divide-y divide-border">
          {(issues ?? []).map((i) => (
            <li key={i.id} className="px-5 py-2 text-sm">
              <span className="font-mono text-xs">{i.number}</span> · {(i.to as { full_name: string } | null)?.full_name ?? (i.rooms as { name: string } | null)?.name}
              <span className="block text-xs text-text-muted">
                {formatDateTime(i.created_at)} · {(i.items as { product_id: string; qty: number }[]).map((x) => `${pname.get(x.product_id) ?? "Product"} ×${x.qty}`).join(", ")}
              </span>
            </li>
          ))}
          {!issues?.length && <li className="px-5 py-3 text-sm text-text-muted">Nothing issued yet.</li>}
        </ul>
      </Card>
    </div>
    </div>
  );
}

async function VendorsTab({ canEdit }: { canEdit: boolean }) {
  const supabase = await createClient();
  const { data } = await supabase.from("vendors").select("id, name, gstin, contact_person, phone, email, address, notes, is_active").order("name");
  return (
    <Card>
      <CardHeader title={`${data?.length ?? 0} ${data?.length === 1 ? "vendor" : "vendors"}`} actions={canEdit && <VendorForm initial={EMPTY_VENDOR} />} />
      <ul className="divide-y divide-border">
        {(data ?? []).map((v) => (
          <li key={v.id} className="flex flex-wrap items-start gap-3 px-5 py-3 text-sm">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {v.name} {!v.is_active && <Badge>Inactive</Badge>}
              </p>
              <p className="text-xs text-text-muted">{[v.gstin && `GSTIN ${v.gstin}`, v.contact_person, v.phone, v.email].filter(Boolean).join(" · ") || "No contact details"}</p>
            </div>
            {canEdit && (
              <VendorForm
                initial={{ id: v.id, name: v.name, gstin: v.gstin ?? "", contactPerson: v.contact_person ?? "", phone: v.phone ?? "", email: v.email ?? "", address: v.address ?? "", notes: v.notes ?? "", isActive: v.is_active }}
              />
            )}
          </li>
        ))}
        {!data?.length && <li className="px-5 py-3 text-sm text-text-muted">No vendors yet.</li>}
      </ul>
    </Card>
  );
}

async function LedgerTab({ branchId }: { branchId: string }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("stock_ledger")
    .select("id, movement, qty, created_at, note, products(name, unit), product_batches(batch_no, expiry), staff_profiles(full_name)")
    .eq("branch_id", branchId)
    .order("created_at", { ascending: false })
    .limit(200);
  return (
    <Card>
      <CardHeader title="Stock register" eyebrow="Every movement, who made it and why (SOP inventory register)" />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-surface-sunken text-left text-xs text-text-muted">
            <tr>
              {["When", "Product", "Batch", "Movement", "Qty", "By"].map((h) => (
                <th key={h} className="px-4 py-2 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((l) => {
              const b = l.product_batches as { batch_no: string; expiry: string | null } | null;
              return (
                <tr key={l.id} className="border-t border-border">
                  <td className="px-4 py-2 text-text-muted">{formatDateTime(l.created_at)}</td>
                  <td className="px-4 py-2">{(l.products as { name: string } | null)?.name}</td>
                  <td className="px-4 py-2 text-text-muted">{b?.batch_no === "-" ? "—" : b?.batch_no}</td>
                  <td className="px-4 py-2">{MOVEMENT[l.movement] ?? l.movement}</td>
                  <td className={cn("px-4 py-2 tabular-nums font-semibold", Number(l.qty) < 0 ? "text-destructive" : "text-status-completed")}>
                    {Number(l.qty) > 0 ? "+" : ""}
                    {qty(l.qty)}
                  </td>
                  <td className="px-4 py-2 text-text-muted">{(l.staff_profiles as { full_name: string } | null)?.full_name ?? "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/** Every active branch of the business: stock can be asked from / sent to any of them, not only your own. */
async function allBranches() {
  const supabase = await createClient();
  const { data } = await supabase.from("branches").select("id, name").eq("is_active", true).order("name");
  return data ?? [];
}
