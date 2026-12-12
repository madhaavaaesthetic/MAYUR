"use client";

import { EMPTY_PRODUCT, EMPTY_VENDOR } from "@/lib/pharmacy-forms";
import { PRODUCT_UNITS } from "@/lib/clinical";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import {
  adjustStock,
  approvePurchaseOrder,
  cancelTransfer,
  dispatchTransfer,
  handleStockRequest,
  issueStock,
  receiveStock,
  receiveTransfer,
  requestTransfer,
  saveProduct,
  savePurchaseOrder,
  saveVendor,
  setBranchStockSettings,
  setPurchaseOrderStatus,
  type ProductInput,
  type VendorInput,
} from "./actions";

export type ProductOpt = { id: string; name: string; unit: string; gstPct: number; costPaise: number; mrpPaise: number | null; batchTracked: boolean; storageNote: string | null };
type Opt = { id: string; name: string };
const toRupees = (p: number | null | undefined) => (p == null ? "" : String(p / 100));

function useRun() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; id?: string }>, success?: string, after?: (id?: string) => void) =>
    start(async () => {
      setError(null);
      setOk(null);
      const res = await fn();
      if (res.error) return setError(res.error);
      if (success) setOk(success);
      after?.(res.id);
      router.refresh();
    });
  return { error, ok, pending, run, router };
}

function ProductSelect({ products, value, onChange, label = "Product" }: { products: ProductOpt[]; value: string; onChange: (id: string) => void; label?: string }) {
  return (
    <Select aria-label={label} className="h-9" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{label}…</option>
      {products.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name} ({p.unit})
        </option>
      ))}
    </Select>
  );
}

// ───────── Product & vendor masters ─────────


export function ProductForm({ initial, categories, label }: { initial: ProductInput; categories: Opt[]; label: string }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(initial);
  const { error, pending, run } = useRun();
  const set = (p: Partial<ProductInput>) => setV((x) => ({ ...x, ...p }));
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass(initial.id ? "ghost" : "primary", "sm")}>
        {initial.id ? "Edit" : <><Plus className="size-3.5" aria-hidden /> {label}</>}
      </button>
    );
  const f = (key: keyof ProductInput, title: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={title} htmlFor={`p-${key}-${initial.id ?? "new"}`}>
      <Input id={`p-${key}-${initial.id ?? "new"}`} value={String(v[key] ?? "")} onChange={(e) => set({ [key]: e.target.value } as Partial<ProductInput>)} {...props} />
    </Field>
  );
  return (
    <div className="mt-2 w-full rounded-[var(--radius-control)] border border-border bg-shell p-4">
      {error && <FormMessage>{error}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-3">
        {f("name", "Name *", { maxLength: 120 })}
        {f("genericName", "Salt / composition", { maxLength: 160 })}
        {f("strength", "Strength (e.g. 2%, 500 mg)", { maxLength: 60 })}
        <Field label="Category" htmlFor={`p-cat-${initial.id ?? "new"}`}>
          <Select id={`p-cat-${initial.id ?? "new"}`} value={v.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
            <option value="">—</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Type" htmlFor={`p-kind-${initial.id ?? "new"}`}>
          <Select id={`p-kind-${initial.id ?? "new"}`} value={v.kind} onChange={(e) => set({ kind: e.target.value as ProductInput["kind"] })}>
            <option value="rx">Prescription (Rx)</option>
            <option value="otc">Over the counter</option>
            <option value="consumable">Consumable</option>
          </Select>
        </Field>
        <Field label="Use" htmlFor={`p-purpose-${initial.id ?? "new"}`}>
          <Select id={`p-purpose-${initial.id ?? "new"}`} value={v.purpose} onChange={(e) => set({ purpose: e.target.value as ProductInput["purpose"] })}>
            <option value="resale">Sold to patients</option>
            <option value="internal">Used in treatments only</option>
            <option value="both">Both</option>
          </Select>
        </Field>
        {f("unit", "Unit * (vial, ml, strip, tube…)", { maxLength: 20, list: "product-units" })}
        <datalist id="product-units">{PRODUCT_UNITS.map((u) => <option key={u} value={u} />)}</datalist>
        {f("packSize", "Units per purchase pack", { inputMode: "decimal" })}
        {f("hsn", "HSN code", { inputMode: "numeric", maxLength: 8 })}
        {f("gstPct", "GST %", { inputMode: "decimal" })}
        {f("mrp", "MRP (₹ per unit)", { inputMode: "decimal" })}
        {f("sellingPrice", "Selling price (₹, incl. GST)", { inputMode: "decimal" })}
        {f("reorderLevel", "Minimum stock (default)", { inputMode: "decimal" })}
        {f("sku", "SKU", { maxLength: 40 })}
        {f("barcode", "Barcode", { maxLength: 60 })}
      </div>
      <Field label="Storage instruction" htmlFor={`p-store-${initial.id ?? "new"}`} className="mt-3" hint="Shown when receiving stock, e.g. Store at 2–8 °C, protect from light.">
        <Input id={`p-store-${initial.id ?? "new"}`} value={v.storageNote} onChange={(e) => set({ storageNote: e.target.value })} maxLength={200} />
      </Field>
      <div className="mt-3 flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={v.batchTracked} onChange={(e) => set({ batchTracked: e.target.checked })} /> Has batch numbers and expiry
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={v.isActive} onChange={(e) => set({ isActive: e.target.checked })} /> Active
        </label>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button type="button" size="sm" pending={pending} onClick={() => run(() => saveProduct(v), undefined, () => (setOpen(false), !initial.id && setV(EMPTY_PRODUCT)))}>
          {pending ? "Saving…" : "Save product"}
        </Button>
      </div>
    </div>
  );
}

export function BranchStockSettings({ productId, branchId, reorder, rack }: { productId: string; branchId: string; reorder: string; rack: string }) {
  const [v, setV] = useState({ reorder, rack });
  const { error, ok, pending, run } = useRun();
  return (
    <div className="flex flex-wrap items-end gap-2">
      <Field label="Minimum stock here" htmlFor="bs-r">
        <Input id="bs-r" className="h-9 w-28" inputMode="decimal" value={v.reorder} onChange={(e) => setV((x) => ({ ...x, reorder: e.target.value }))} />
      </Field>
      <Field label="Rack / shelf" htmlFor="bs-k">
        <Input id="bs-k" className="h-9 w-32" value={v.rack} onChange={(e) => setV((x) => ({ ...x, rack: e.target.value }))} />
      </Field>
      <Button type="button" size="sm" variant="secondary" pending={pending} onClick={() => run(() => setBranchStockSettings(productId, branchId, v.reorder, v.rack), "Saved.")}>
        Save
      </Button>
      {error && <span className="text-xs text-destructive">{error}</span>}
      {ok && <span className="text-xs text-status-completed">{ok}</span>}
    </div>
  );
}


export function VendorForm({ initial }: { initial: VendorInput }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(initial);
  const { error, pending, run } = useRun();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass(initial.id ? "ghost" : "primary", "sm")}>
        {initial.id ? "Edit" : <><Plus className="size-3.5" aria-hidden /> Add vendor</>}
      </button>
    );
  const f = (key: keyof VendorInput, title: string) => (
    <Field label={title} htmlFor={`v-${key}-${initial.id ?? "new"}`}>
      <Input id={`v-${key}-${initial.id ?? "new"}`} value={String(v[key] ?? "")} onChange={(e) => setV((x) => ({ ...x, [key]: e.target.value }))} />
    </Field>
  );
  return (
    <div className="mt-2 w-full rounded-[var(--radius-control)] border border-border bg-shell p-4">
      {error && <FormMessage>{error}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-3">
        {f("name", "Name *")}
        {f("gstin", "GSTIN")}
        {f("contactPerson", "Contact person")}
        {f("phone", "Phone")}
        {f("email", "Email")}
        {f("address", "Address")}
      </div>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={v.isActive} onChange={(e) => setV((x) => ({ ...x, isActive: e.target.checked }))} /> Active
      </label>
      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button type="button" size="sm" pending={pending} onClick={() => run(() => saveVendor(v), undefined, () => (setOpen(false), !initial.id && setV(EMPTY_VENDOR)))}>
          {pending ? "Saving…" : "Save vendor"}
        </Button>
      </div>
    </div>
  );
}

// ───────── Purchase orders ─────────

type PoRow = { productId: string; qty: string; rate: string; gst: string };

export function PurchaseOrderForm({ branchId, vendors, products, initial }: { branchId: string; vendors: Opt[]; products: ProductOpt[]; initial?: { poId: string; vendorId: string; expected: string; notes: string; rows: PoRow[] } }) {
  const [vendorId, setVendorId] = useState(initial?.vendorId ?? "");
  const [expected, setExpected] = useState(initial?.expected ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [rows, setRows] = useState<PoRow[]>(initial?.rows ?? [{ productId: "", qty: "", rate: "", gst: "" }]);
  const { error, pending, run, router } = useRun();
  const total = rows.reduce((s, r) => s + (Number(r.qty) || 0) * (Number(r.rate) || 0) * (1 + (Number(r.gst) || 0) / 100), 0);
  const pick = (i: number, id: string) => {
    const p = products.find((x) => x.id === id);
    setRows((x) => x.map((y, j) => (j === i ? { ...y, productId: id, rate: y.rate || toRupees(p?.costPaise || null), gst: y.gst || String(p?.gstPct ?? "") } : y)));
  };
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Vendor" htmlFor="po-v" required>
          <Select id="po-v" value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
            <option value="">Choose…</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Expected by" htmlFor="po-e">
          <Input id="po-e" type="date" value={expected} onChange={(e) => setExpected(e.target.value)} />
        </Field>
        <Field label="Notes" htmlFor="po-n">
          <Input id="po-n" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </Field>
      </div>
      <div className="flex flex-col gap-2">
        <div className="hidden grid-cols-[2fr_1fr_1fr_1fr_auto] gap-2 text-xs font-semibold text-text-muted sm:grid">
          <span>Product</span>
          <span>Quantity (units)</span>
          <span>Cost ₹ / unit (before GST)</span>
          <span>GST %</span>
          <span />
        </div>
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
            <div className="col-span-2 sm:col-span-1">
              <ProductSelect products={products} value={r.productId} onChange={(id) => pick(i, id)} />
            </div>
            <Input aria-label="Quantity" className="h-9" inputMode="decimal" placeholder="Qty" value={r.qty} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, qty: e.target.value } : y)))} />
            <Input aria-label="Cost per unit" className="h-9" inputMode="decimal" placeholder="Cost" value={r.rate} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, rate: e.target.value } : y)))} />
            <Input aria-label="GST %" className="h-9" inputMode="decimal" placeholder="GST" value={r.gst} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, gst: e.target.value } : y)))} />
            <button type="button" onClick={() => setRows((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : x))} className="px-2 text-text-muted hover:text-destructive" aria-label="Remove line">
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
        ))}
        <button type="button" onClick={() => setRows((x) => [...x, { productId: "", qty: "", rate: "", gst: "" }])} className={buttonClass("secondary", "sm", "self-start")}>
          <Plus className="size-4" aria-hidden /> Add product
        </button>
      </div>
      <div className="flex items-center justify-between">
        <span className="text-sm text-text-muted">Estimated total ₹{total.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>
        <Button
          type="button"
          pending={pending}
          onClick={() =>
            run(
              () =>
                savePurchaseOrder({
                  poId: initial?.poId ?? null,
                  branchId,
                  vendorId,
                  expected,
                  notes,
                  lines: rows.filter((r) => r.productId && Number(r.qty) > 0).map((r) => ({ productId: r.productId, qty: Number(r.qty), ratePaise: Math.round((Number(r.rate) || 0) * 100), gstPct: Number(r.gst) || 0 })),
                }),
              undefined,
              (id) => id && router.push(`/pharmacy/purchases/${id}`),
            )
          }
        >
          {pending ? "Saving…" : initial ? "Save changes" : "Save draft order"}
        </Button>
      </div>
      <p className="text-xs text-text-muted">A draft order needs approval by someone other than the person who raised it before it is sent or received (SOP 7.2).</p>
    </div>
  );
}

export function PurchaseOrderActions({ poId, status, approved, canApprove, canEdit }: { poId: string; status: string; approved: boolean; canApprove: boolean; canEdit: boolean }) {
  const { error, pending, run } = useRun();
  const b = (label: string, fn: () => Promise<{ error?: string }>, v: "primary" | "secondary" | "ghost" = "secondary") => (
    <button type="button" disabled={pending} className={buttonClass(v, "sm")} onClick={() => run(fn)}>
      {label}
    </button>
  );
  return (
    <span className="flex flex-wrap items-center gap-2">
      {status === "draft" && !approved && canApprove && b("Approve", () => approvePurchaseOrder(poId), "primary")}
      {status === "draft" && approved && canEdit && b("Mark as sent to vendor", () => setPurchaseOrderStatus(poId, "sent"), "primary")}
      {(status === "draft" || status === "sent") && canEdit && b("Cancel order", () => setPurchaseOrderStatus(poId, "cancelled"), "ghost")}
      {(status === "sent" || status === "partial") && canEdit && b("Close (nothing more coming)", () => setPurchaseOrderStatus(poId, "closed"), "ghost")}
      {error && <span className="w-full text-xs text-destructive">{error}</span>}
    </span>
  );
}

// ───────── Receiving ─────────

type RecvRow = { productId: string; poItemId: string | null; batchNo: string; expiry: string; qty: string; freeQty: string; cost: string; gst: string; mrp: string };

export function ReceiveForm({ branchId, poId, vendorId, vendors, products, initialRows }: { branchId: string; poId: string | null; vendorId: string | null; vendors: Opt[]; products: ProductOpt[]; initialRows: RecvRow[] }) {
  const [vendor, setVendor] = useState(vendorId ?? "");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [rows, setRows] = useState<RecvRow[]>(initialRows.length ? initialRows : [{ productId: "", poItemId: null, batchNo: "", expiry: "", qty: "", freeQty: "", cost: "", gst: "", mrp: "" }]);
  const [checks, setChecks] = useState({ quantity: false, product_details: false, batch_expiry: false, packaging: false });
  const { error, pending, run, router } = useRun();
  const set = (i: number, p: Partial<RecvRow>) => setRows((x) => x.map((y, j) => (j === i ? { ...y, ...p } : y)));
  const pick = (i: number, id: string) => {
    const p = products.find((x) => x.id === id);
    set(i, { productId: id, cost: toRupees(p?.costPaise || null), gst: String(p?.gstPct ?? ""), mrp: toRupees(p?.mrpPaise) });
  };
  const storage = useMemo(() => [...new Set(rows.map((r) => products.find((p) => p.id === r.productId)?.storageNote).filter(Boolean))], [rows, products]);
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Vendor" htmlFor="rc-v">
          <Select id="rc-v" value={vendor} onChange={(e) => setVendor(e.target.value)} disabled={!!poId}>
            <option value="">—</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Vendor bill no." htmlFor="rc-in">
          <Input id="rc-in" value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} maxLength={60} />
        </Field>
        <Field label="Vendor bill date" htmlFor="rc-id">
          <Input id="rc-id" type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} />
        </Field>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="text-left text-xs text-text-muted">
            <tr>
              {["Product", "Batch no.", "Expiry", "Qty", "Free", "Cost ₹/unit", "GST %", "MRP ₹", ""].map((h) => (
                <th key={h} className="px-1 pb-1 font-semibold">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const p = products.find((x) => x.id === r.productId);
              return (
                <tr key={i}>
                  <td className="p-1">
                    {r.poItemId ? <span className="text-sm font-semibold">{p?.name}</span> : <ProductSelect products={products} value={r.productId} onChange={(id) => pick(i, id)} />}
                  </td>
                  <td className="p-1">
                    <Input aria-label="Batch no." className="h-9" value={r.batchNo} disabled={p ? !p.batchTracked : false} placeholder={p && !p.batchTracked ? "—" : "Batch"} onChange={(e) => set(i, { batchNo: e.target.value })} />
                  </td>
                  <td className="p-1">
                    <Input className="h-9" type="date" value={r.expiry} disabled={p ? !p.batchTracked : false} onChange={(e) => set(i, { expiry: e.target.value })} />
                  </td>
                  <td className="p-1">
                    <Input className="h-9 w-20" inputMode="decimal" value={r.qty} onChange={(e) => set(i, { qty: e.target.value })} />
                  </td>
                  <td className="p-1">
                    <Input className="h-9 w-16" inputMode="decimal" value={r.freeQty} onChange={(e) => set(i, { freeQty: e.target.value })} />
                  </td>
                  <td className="p-1">
                    <Input className="h-9 w-24" inputMode="decimal" value={r.cost} onChange={(e) => set(i, { cost: e.target.value })} />
                  </td>
                  <td className="p-1">
                    <Input className="h-9 w-16" inputMode="decimal" value={r.gst} onChange={(e) => set(i, { gst: e.target.value })} />
                  </td>
                  <td className="p-1">
                    <Input className="h-9 w-20" inputMode="decimal" value={r.mrp} onChange={(e) => set(i, { mrp: e.target.value })} />
                  </td>
                  <td className="p-1">
                    <button type="button" onClick={() => setRows((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : x))} className="px-1 text-text-muted hover:text-destructive" aria-label="Remove line">
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!poId && (
        <button type="button" onClick={() => setRows((x) => [...x, { productId: "", poItemId: null, batchNo: "", expiry: "", qty: "", freeQty: "", cost: "", gst: "", mrp: "" }])} className={buttonClass("secondary", "sm", "self-start")}>
          <Plus className="size-4" aria-hidden /> Add product
        </button>
      )}
      {storage.length > 0 && <p className="rounded-[var(--radius-control)] bg-surface-sunken px-3 py-2 text-xs">Storage: {storage.join(" · ")}</p>}
      <fieldset className="rounded-[var(--radius-control)] border border-border p-3">
        <legend className="px-1 text-[13px] font-semibold">Receipt checks (SOP 7.3)</legend>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {(
            [
              ["quantity", "Quantity counted and matches the bill"],
              ["product_details", "Products match what was ordered"],
              ["batch_expiry", "Batch numbers and expiry dates checked"],
              ["packaging", "Packaging intact, nothing damaged or leaking"],
            ] as const
          ).map(([k, l]) => (
            <label key={k} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={checks[k]} onChange={(e) => setChecks((x) => ({ ...x, [k]: e.target.checked }))} /> {l}
            </label>
          ))}
        </div>
      </fieldset>
      <Button
        type="button"
        className="self-end"
        pending={pending}
        onClick={() =>
          run(
            () =>
              receiveStock({
                branchId,
                vendorId: vendor || null,
                poId,
                invoiceNo,
                invoiceDate,
                notes: "",
                verification: checks,
                lines: rows
                  .filter((r) => r.productId && Number(r.qty) > 0)
                  .map((r) => ({
                    productId: r.productId,
                    poItemId: r.poItemId,
                    batchNo: r.batchNo,
                    expiry: r.expiry,
                    qty: Number(r.qty),
                    freeQty: Number(r.freeQty) || 0,
                    costPaise: Math.round((Number(r.cost) || 0) * 100),
                    gstPct: Number(r.gst) || 0,
                    mrpPaise: r.mrp ? Math.round(Number(r.mrp) * 100) : null,
                  })),
              }),
            undefined,
            () => router.push("/pharmacy?tab=purchases"),
          )
        }
      >
        {pending ? "Saving…" : "Receive into stock"}
      </Button>
    </div>
  );
}

// ───────── Transfers ─────────

/**
 * Stock transfer between clinics. "Send": stock leaves one of your clinics now (earliest expiry first) and
 * is in transit until the other clinic receives it. "Ask": a request the other clinic dispatches.
 * `stock` is what is usable (in stock minus expired) at each of your clinics, so you can only send what is there.
 */
export function TransferForm({
  branchId,
  myBranches,
  branches,
  products,
  stock,
  initialSend,
}: {
  branchId: string;
  myBranches: Opt[];
  branches: Opt[];
  products: ProductOpt[];
  stock: Record<string, Record<string, number>>;
  /** From the Stock tab's "Send": start a send of this product. */
  initialSend?: string | null;
}) {
  const [mode, setMode] = useState<"request" | "send">(initialSend ? "send" : "request");
  const [mine, setMine] = useState(branchId); // the clinic sending (send) or receiving (request)
  const [other, setOther] = useState("");
  const [rows, setRows] = useState([{ productId: initialSend ?? "", qty: "" }]);
  const [notes, setNotes] = useState("");
  const { error, pending, run, router } = useRun();
  const have = stock[mine] ?? {};
  const unit = (id: string) => products.find((p) => p.id === id)?.unit ?? "";
  const sendable = products.filter((p) => (have[p.id] ?? 0) > 0);
  const lines = rows.filter((r) => r.productId && Number(r.qty) > 0).map((r) => ({ productId: r.productId, qty: Number(r.qty) }));
  const bad = rows.find((r) => r.qty.trim() !== "" && (!Number.isFinite(Number(r.qty)) || Number(r.qty) <= 0));
  const tooMuch = mode === "send" ? lines.find((l) => l.qty > (have[l.productId] ?? 0)) : undefined;
  const dupe = lines.find((l, i) => lines.findIndex((x) => x.productId === l.productId) !== i);
  const problem = bad
    ? "Quantities must be more than 0."
    : tooMuch
      ? `Only ${have[tooMuch.productId] ?? 0} ${unit(tooMuch.productId)} of ${products.find((p) => p.id === tooMuch.productId)?.name ?? "that product"} is available to send.`
      : dupe
        ? "Each product once, please: add the quantities together."
        : null;
  const switchMode = (k: "request" | "send") => {
    setMode(k);
    if (k === "send") setRows((x) => x.map((r) => (r.productId && !(have[r.productId] ?? 0) ? { ...r, productId: "" } : r)));
  };
  const switchMine = (id: string) => {
    setMine(id);
    if (other === id) setOther("");
    const next = stock[id] ?? {};
    if (mode === "send") setRows((x) => x.map((r) => (r.productId && !(next[r.productId] ?? 0) ? { ...r, productId: "" } : r)));
  };

  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["send", "Send stock to another clinic"],
            ["request", "Ask another clinic for stock"],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" onClick={() => switchMode(k)} className={cn("rounded-full px-3 py-1 text-xs font-semibold", mode === k ? "bg-peacock text-white" : "bg-surface-sunken text-text-muted")}>
            {l}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={mode === "send" ? "From (your clinic)" : "From"} htmlFor="tf-from">
          {mode === "send" ? (
            <Select id="tf-from" value={mine} onChange={(e) => switchMine(e.target.value)} disabled={myBranches.length < 2}>
              {myBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          ) : (
            <BranchPick id="tf-from" branches={branches} exclude={mine} value={other} onChange={setOther} />
          )}
        </Field>
        <Field label={mode === "send" ? "To" : "To (your clinic)"} htmlFor="tf-to">
          {mode === "send" ? (
            <BranchPick id="tf-to" branches={branches} exclude={mine} value={other} onChange={setOther} />
          ) : (
            <Select id="tf-to" value={mine} onChange={(e) => switchMine(e.target.value)} disabled={myBranches.length < 2}>
              {myBranches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      {mode === "send" && !sendable.length && <p className="text-sm text-text-muted">Nothing in stock at this clinic to send.</p>}
      {rows.map((r, i) => {
        const avail = have[r.productId] ?? 0;
        return (
          <div key={i} className="grid grid-cols-[2fr_1fr_auto] items-start gap-2">
            {mode === "send" ? (
              <Select aria-label="Product" className="h-9" value={r.productId} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, productId: e.target.value } : y)))}>
                <option value="">Product…</option>
                {sendable.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} · {have[p.id]} {p.unit} available
                  </option>
                ))}
              </Select>
            ) : (
              <ProductSelect products={products} value={r.productId} onChange={(id) => setRows((x) => x.map((y, j) => (j === i ? { ...y, productId: id } : y)))} />
            )}
            <div>
              <Input
                aria-label="Quantity"
                className={cn("h-9", mode === "send" && r.productId && Number(r.qty) > avail && "border-destructive")}
                inputMode="decimal"
                placeholder="Qty"
                value={r.qty}
                onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, qty: e.target.value } : y)))}
              />
              {mode === "send" && r.productId && (
                <button type="button" className="mt-0.5 text-[11px] text-peacock hover:underline" onClick={() => setRows((x) => x.map((y, j) => (j === i ? { ...y, qty: String(avail) } : y)))}>
                  All {avail} {unit(r.productId)}
                </button>
              )}
            </div>
            <button type="button" onClick={() => setRows((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : x))} className="px-2 pt-2 text-text-muted hover:text-destructive" aria-label="Remove line">
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
        );
      })}
      <button type="button" onClick={() => setRows((x) => [...x, { productId: "", qty: "" }])} className={buttonClass("secondary", "sm", "self-start")}>
        <Plus className="size-4" aria-hidden /> Add product
      </button>
      <Input aria-label="Note" placeholder="Note (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
      {problem && <p className="text-sm text-destructive">{problem}</p>}
      <Button
        type="button"
        size="sm"
        className="self-end"
        pending={pending}
        disabled={!other || !lines.length || !!problem}
        onClick={() =>
          run(
            () => (mode === "request" ? requestTransfer(other, mine, lines, notes) : dispatchTransfer(null, mine, other, lines, notes)),
            undefined,
            (id) => id && router.push(`/pharmacy/transfers/${id}`),
          )
        }
      >
        {mode === "request" ? "Send request" : "Dispatch (earliest expiry first)"}
      </Button>
    </div>
  );
}

function BranchPick({ id, branches, exclude, value, onChange }: { id: string; branches: Opt[]; exclude: string; value: string; onChange: (id: string) => void }) {
  return (
    <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Choose clinic…</option>
      {branches
        .filter((b) => b.id !== exclude)
        .map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
    </Select>
  );
}

export function TransferActions({ transfer, lines, requested, canDispatch, canReceive }: {
  transfer: { id: string; status: string; fromBranch: string; toBranch: string; toName: string };
  lines: { id: string; product: string; batch: string; qty: number }[];
  requested: { productId: string; product: string; qty: number }[];
  canDispatch: boolean;
  canReceive: boolean;
}) {
  const [sendQty, setSendQty] = useState<Record<string, string>>(Object.fromEntries(requested.map((r) => [r.productId, String(r.qty)])));
  const [got, setGot] = useState<Record<string, { qty: string; note: string }>>(Object.fromEntries(lines.map((l) => [l.id, { qty: String(l.qty), note: "" }])));
  const { error, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {transfer.status === "requested" && canDispatch && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">Send from this branch (earliest expiry first)</p>
          {requested.map((r) => (
            <div key={r.productId} className="flex items-center gap-2 text-sm">
              <span className="flex-1">
                {r.product} <span className="text-text-muted">· asked {r.qty}</span>
              </span>
              <Input className="h-9 w-24" inputMode="decimal" value={sendQty[r.productId] ?? ""} onChange={(e) => setSendQty((x) => ({ ...x, [r.productId]: e.target.value }))} />
            </div>
          ))}
          <Button
            type="button"
            size="sm"
            className="self-end"
            pending={pending}
            onClick={() =>
              run(() =>
                dispatchTransfer(
                  transfer.id,
                  transfer.fromBranch,
                  transfer.toBranch,
                  Object.entries(sendQty)
                    .filter(([, q]) => Number(q) > 0)
                    .map(([productId, q]) => ({ productId, qty: Number(q) })),
                  "",
                ),
              )
            }
          >
            Dispatch
          </Button>
        </div>
      )}
      {transfer.status === "dispatched" && canReceive && (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">Receive at {transfer.toName}: count what arrived</p>
          {lines.map((l) => (
            <div key={l.id} className="grid items-center gap-2 text-sm sm:grid-cols-[2fr_1fr_2fr]">
              <span>
                {l.product} <span className="text-text-muted">· batch {l.batch} · sent {l.qty}</span>
              </span>
              <Input className="h-9" inputMode="decimal" value={got[l.id]?.qty ?? ""} onChange={(e) => setGot((x) => ({ ...x, [l.id]: { ...x[l.id]!, qty: e.target.value } }))} aria-label="Received quantity" />
              {Number(got[l.id]?.qty) < l.qty && (
                <Input aria-label="What happened to the rest?" className="h-9" placeholder="What happened to the rest?" value={got[l.id]?.note ?? ""} onChange={(e) => setGot((x) => ({ ...x, [l.id]: { ...x[l.id]!, note: e.target.value } }))} />
              )}
            </div>
          ))}
          <Button type="button" size="sm" className="self-end" pending={pending} onClick={() => run(() => receiveTransfer(transfer.id, lines.map((l) => ({ lineId: l.id, qty: Number(got[l.id]?.qty) || 0, note: got[l.id]?.note ?? "" }))))}>
            Receive
          </Button>
        </div>
      )}
      {transfer.status === "requested" && (
        <button type="button" disabled={pending} className={buttonClass("ghost", "xs", "self-start")} onClick={() => run(() => cancelTransfer(transfer.id))}>
          Cancel request
        </button>
      )}
    </div>
  );
}

// ───────── Opening stock, stock take, write-off ─────────

export type BatchOpt = { id: string; productId: string; label: string; onHand: number };

export function AdjustForm({ branchId, products, batches, canAdjust }: { branchId: string; products: ProductOpt[]; batches: BatchOpt[]; canAdjust: boolean }) {
  const [kind, setKind] = useState<"opening" | "stock_take" | "writeoff" | "adjustment">("opening");
  const [reason, setReason] = useState("");
  const blank = { productId: "", batchId: "", batchNo: "", expiry: "", qty: "", cost: "", reason: "expired" };
  const [rows, setRows] = useState([blank]);
  const { error, ok, pending, run } = useRun();
  const set = (i: number, p: Partial<typeof blank>) => setRows((x) => x.map((y, j) => (j === i ? { ...y, ...p } : y)));
  const items = rows
    .filter((r) => (kind === "opening" ? r.productId : r.batchId) && r.qty !== "")
    .map((r) =>
      kind === "opening"
        ? { product_id: r.productId, batch_no: r.batchNo || null, expiry: r.expiry || null, qty: Number(r.qty), cost_paise: r.cost ? Math.round(Number(r.cost) * 100) : null }
        : kind === "stock_take"
          ? { batch_id: r.batchId, counted_qty: Number(r.qty) }
          : kind === "writeoff"
            ? { batch_id: r.batchId, qty: Number(r.qty), reason: r.reason }
            : { batch_id: r.batchId, qty_delta: Number(r.qty) },
    );
  const kinds = [
    ["opening", "Opening stock"],
    ["stock_take", "Stock take (count)"],
    ["writeoff", "Write-off (expired / damaged)"],
    ...(canAdjust ? ([["adjustment", "Correction (+/−)"]] as const) : []),
  ] as const;
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="flex flex-wrap gap-1.5">
        {kinds.map(([k, l]) => (
          <button key={k} type="button" onClick={() => (setKind(k), setRows([blank]))} className={cn("rounded-full px-3 py-1 text-xs font-semibold", kind === k ? "bg-peacock text-white" : "bg-surface-sunken text-text-muted")}>
            {l}
          </button>
        ))}
      </div>
      <p className="text-xs text-text-muted">
        {kind === "opening" && "Stock already on the shelf when you start using MAYUR. Enter each batch with its expiry."}
        {kind === "stock_take" && "Count what is physically there; the system records the difference (variance) for the report."}
        {kind === "writeoff" && "Remove expired or damaged stock so it can't be sold or used (SOP: segregate expired stock)."}
        {kind === "adjustment" && "A correction with a reason. Needs approval rights."}
      </p>
      {rows.map((r, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[2fr_1fr_1fr_1fr_auto]">
          {kind === "opening" ? (
            <>
              <ProductSelect products={products} value={r.productId} onChange={(id) => set(i, { productId: id, cost: toRupees(products.find((p) => p.id === id)?.costPaise || null) })} />
              <Input aria-label="Batch no." className="h-9" placeholder="Batch no." value={r.batchNo} onChange={(e) => set(i, { batchNo: e.target.value })} />
              <Input className="h-9" type="date" aria-label="Expiry" value={r.expiry} onChange={(e) => set(i, { expiry: e.target.value })} />
              <span className="grid grid-cols-2 gap-2">
                <Input aria-label="Quantity" className="h-9" inputMode="decimal" placeholder="Qty" value={r.qty} onChange={(e) => set(i, { qty: e.target.value })} />
                <Input aria-label="Cost per unit" className="h-9" inputMode="decimal" placeholder="Cost ₹" value={r.cost} onChange={(e) => set(i, { cost: e.target.value })} />
              </span>
            </>
          ) : (
            <>
              <Select aria-label="Batch" className="h-9 sm:col-span-2" value={r.batchId} onChange={(e) => set(i, { batchId: e.target.value })}>
                <option value="">Product · batch…</option>
                {batches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label} — {b.onHand} in stock
                  </option>
                ))}
              </Select>
              <Input aria-label="Quantity" className="h-9" inputMode="decimal" placeholder={kind === "stock_take" ? "Counted" : kind === "writeoff" ? "Qty to remove" : "+/− qty"} value={r.qty} onChange={(e) => set(i, { qty: e.target.value })} />
              {kind === "writeoff" ? (
                <Select aria-label="Reason" className="h-9" value={r.reason} onChange={(e) => set(i, { reason: e.target.value })}>
                  <option value="expired">Expired</option>
                  <option value="damaged">Damaged</option>
                  <option value="lost">Lost</option>
                  <option value="sample">Sample</option>
                  <option value="other">Other</option>
                </Select>
              ) : (
                <span />
              )}
            </>
          )}
          <button type="button" onClick={() => setRows((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : x))} className="px-2 text-text-muted hover:text-destructive" aria-label="Remove line">
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => setRows((x) => [...x, blank])} className={buttonClass("secondary", "sm", "self-start")}>
        <Plus className="size-4" aria-hidden /> Add line
      </button>
      {(kind === "adjustment" || kind === "stock_take") && <Textarea rows={2} placeholder={kind === "adjustment" ? "Reason (required)" : "Note"} value={reason} onChange={(e) => setReason(e.target.value)} />}
      <Button type="button" size="sm" className="self-end" pending={pending} disabled={!items.length} onClick={() => run(() => adjustStock(branchId, kind, reason, items), "Saved to the stock register.", () => setRows([blank]))}>
        Save
      </Button>
    </div>
  );
}

export function IssueStockForm({ branchId, products, staff, rooms, requestId = null, defaultTo = "", onDone }: { branchId: string; products: ProductOpt[]; staff: Opt[]; rooms: Opt[]; requestId?: string | null; defaultTo?: string; onDone?: () => void }) {
  const [rows, setRows] = useState([{ productId: "", qty: "" }]);
  const [to, setTo] = useState(defaultTo);
  const [room, setRoom] = useState("");
  const [note, setNote] = useState("");
  const { error, ok, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-2">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-2 sm:grid-cols-2">
        <Select aria-label="Issued to" className="h-9" value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="">Person…</option>
          {staff.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </Select>
        <Select aria-label="Room" className="h-9" value={room} onChange={(e) => setRoom(e.target.value)}>
          <option value="">Room (optional)…</option>
          {rooms.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </Select>
      </div>
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[2fr_1fr_auto] gap-2">
          <ProductSelect products={products} value={r.productId} onChange={(id) => setRows((x) => x.map((y, j) => (j === i ? { ...y, productId: id } : y)))} />
          <Input aria-label="Quantity" className="h-9" inputMode="decimal" placeholder="Qty" value={r.qty} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, qty: e.target.value } : y)))} />
          <button type="button" onClick={() => setRows((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : x))} className="px-2 text-text-muted hover:text-destructive" aria-label="Remove line">
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => setRows((x) => [...x, { productId: "", qty: "" }])} className={buttonClass("secondary", "sm", "self-start")}>
        <Plus className="size-4" aria-hidden /> Add product
      </button>
      <Input aria-label="Note" placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      <Button
        type="button"
        size="sm"
        className="self-end"
        pending={pending}
        onClick={() =>
          run(
            () => issueStock({ branchId, lines: rows.map((r) => ({ productId: r.productId, qty: Number(r.qty) })), issuedTo: to, roomId: room, note, requestId }),
            "Issued — stock reduced, earliest expiry first.",
            () => (setRows([{ productId: "", qty: "" }]), setNote(""), onDone?.()),
          )
        }
      >
        Issue from stock
      </Button>
    </div>
  );
}

export function StockRequestActions({ id, branchId, products, staff, rooms, requesterId }: { id: string; branchId: string; products: ProductOpt[]; staff: Opt[]; rooms: Opt[]; requesterId: string }) {
  const [note, setNote] = useState("");
  const [issuing, setIssuing] = useState(false);
  const { error, pending, run } = useRun();
  if (issuing)
    return (
      <div className="mt-2 rounded-[var(--radius-control)] border border-border bg-shell p-3">
        <IssueStockForm branchId={branchId} products={products} staff={staff} rooms={rooms} requestId={id} defaultTo={requesterId} onDone={() => setIssuing(false)} />
        <button type="button" onClick={() => setIssuing(false)} className={buttonClass("ghost", "xs", "mt-1")}>
          Cancel
        </button>
      </div>
    );
  return (
    <span className="mt-1 flex flex-wrap items-center gap-2">
      <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setIssuing(true)}>
        Issue from stock
      </button>
      <Input aria-label="Note / reason" className="h-8 w-56" placeholder="Note / reason" value={note} onChange={(e) => setNote(e.target.value)} />
      <button type="button" disabled={pending} className={buttonClass("secondary", "sm")} onClick={() => run(() => handleStockRequest(id, "ordered", note))}>
        Ordered
      </button>
      <button type="button" disabled={pending} className={buttonClass("ghost", "sm")} onClick={() => run(() => handleStockRequest(id, "rejected", note))}>
        Reject
      </button>
      {error && <span className="w-full text-xs text-destructive">{error}</span>}
    </span>
  );
}
