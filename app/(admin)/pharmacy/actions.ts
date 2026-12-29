"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { sopError } from "@/config/sop";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const paise = (rupees: string) => (rupees.trim() === "" ? null : Math.round(Number(rupees) * 100));
type Result = { error?: string; id?: string };
const done = (id?: string): Result => (revalidatePath("/pharmacy", "layout"), { id });

// ───────── Masters ─────────

const productInput = z.object({
  id: uuid.nullable(),
  name: z.string().trim().min(2, "Enter the product name.").max(120),
  genericName: z.string().trim().max(160),
  strength: z.string().trim().max(60),
  sku: z.string().trim().max(40),
  barcode: z.string().trim().max(60),
  categoryId: z.string(),
  kind: z.enum(["rx", "otc", "consumable"]),
  purpose: z.enum(["resale", "internal", "both"]),
  unit: z.string().trim().min(1, "Enter the unit (tube, vial, strip…).").max(20),
  packSize: z.string(),
  hsn: z.string().trim().max(8),
  gstPct: z.string(),
  mrp: z.string(),
  sellingPrice: z.string(),
  batchTracked: z.boolean(),
  reorderLevel: z.string(),
  storageNote: z.string().trim().max(200),
  isActive: z.boolean(),
});
export type ProductInput = z.infer<typeof productInput>;

export async function saveProduct(raw: ProductInput): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "pharmacy", "edit")) return { error: "Only the inventory in-charge edits products." };
  const parsed = productInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the product." };
  const v = parsed.data;
  if (v.hsn && !/^\d{4,8}$/.test(v.hsn)) return { error: "HSN is 4–8 digits." };
  const gst = Number(v.gstPct);
  if (!(gst >= 0 && gst <= 40)) return { error: "GST % must be 0–40." };
  const row = {
    name: v.name,
    generic_name: v.genericName || null,
    strength: v.strength || null,
    sku: v.sku || null,
    barcode: v.barcode || null,
    category_id: v.categoryId || null,
    kind: v.kind,
    purpose: v.purpose,
    unit: v.unit,
    pack_size: Number(v.packSize) > 0 ? Number(v.packSize) : 1,
    hsn: v.hsn || null,
    gst_pct: gst,
    mrp_paise: paise(v.mrp),
    selling_price_paise: paise(v.sellingPrice) ?? 0,
    batch_tracked: v.batchTracked,
    default_reorder_level: Number(v.reorderLevel) >= 0 ? Number(v.reorderLevel) || 0 : 0,
    storage_note: v.storageNote || null,
    is_active: v.isActive,
  };
  const supabase = await createClient();
  const res = v.id
    ? await supabase.from("products").update(row).eq("id", v.id).select("id").single()
    : await supabase.from("products").insert({ ...row, business_id: ctx.staff.businessId }).select("id").single();
  if (res.error) return { error: res.error.code === "23505" ? "Another product already uses that SKU or barcode." : "Couldn't save the product." };
  return done(res.data.id);
}

/**
 * Deletes products from the list. Never-used products are removed for good; products with any history
 * (stock, purchases, transfers, bills, prescriptions, plans, shop orders) are archived so that history
 * still reads correctly. Both disappear from the product list and every picker.
 */
export async function deleteProducts(ids: string[]): Promise<{ error?: string; deleted?: number; archived?: number }> {
  const ctx = await requireStaff();
  if (!can(ctx, "pharmacy", "delete")) return { error: "You don't have permission to delete products." };
  const parsed = z.array(uuid).min(1, "Pick at least one product.").max(500, "Delete at most 500 products at a time.").safeParse([...new Set(ids)]);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Pick the products again." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_products", { p_ids: parsed.data });
  if (error) return { error: error.code === "42501" ? "You don't have permission to delete products." : "Couldn't delete the products. Nothing was changed." };
  revalidatePath("/pharmacy", "layout");
  const r = (data ?? {}) as { deleted?: number; archived?: number };
  return { deleted: Number(r.deleted ?? 0), archived: Number(r.archived ?? 0) };
}

/** Brings an archived product back into the list and the pickers. */
export async function restoreProduct(id: string): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "pharmacy", "delete")) return { error: "You don't have permission to restore products." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("restore_product", { p_id: uuid.parse(id) });
  if (error) return { error: error.code === "23505" ? "Another product now uses this SKU or barcode. Change that one first." : "Couldn't restore the product." };
  return done(id);
}

/** Records a missing expiry on a stock batch, or corrects one (correcting needs pharmacy.approve). */
export async function setBatchExpiry(batchId: string, expiry: string): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "pharmacy", "edit")) return { error: "You don't have permission to change stock batches." };
  const parsed = z.object({ batchId: uuid, expiry: date }).safeParse({ batchId, expiry });
  if (!parsed.success) return { error: "Pick the expiry date." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_batch_expiry", { p_batch: parsed.data.batchId, p_expiry: parsed.data.expiry });
  if (error) {
    if (error.code === "42501") return { error: /Center Head/.test(error.message) ? error.message : "You don't have permission at this branch." };
    if (error.code === "23505") return { error: "This branch already has that batch with that expiry." };
    if (error.code === "22023") return { error: "Enter a real expiry date." };
    return { error: "Couldn't save the expiry." };
  }
  return done(batchId);
}

export async function setBranchStockSettings(productId: string, branchId: string, reorderLevel: string, rack: string): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "pharmacy", "edit")) return { error: "Only the inventory in-charge sets minimum stock." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("product_branch_settings")
    .upsert({ product_id: uuid.parse(productId), branch_id: uuid.parse(branchId), reorder_level: Math.max(0, Number(reorderLevel) || 0), rack: rack.trim().slice(0, 40) || null });
  return error ? { error: "Couldn't save." } : done();
}

const vendorInput = z.object({
  id: uuid.nullable(),
  name: z.string().trim().min(2, "Enter the vendor name.").max(120),
  gstin: z.string().trim().toUpperCase(),
  contactPerson: z.string().trim().max(120),
  phone: z.string().trim().max(20),
  email: z.string().trim().max(120),
  address: z.string().trim().max(300),
  notes: z.string().trim().max(500),
  isActive: z.boolean(),
});
export type VendorInput = z.infer<typeof vendorInput>;

export async function saveVendor(raw: VendorInput): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "pharmacy", "edit")) return { error: "You can't edit vendors." };
  const parsed = vendorInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the vendor." };
  const v = parsed.data;
  if (v.gstin && !/^[0-9]{2}[A-Z0-9]{13}$/.test(v.gstin)) return { error: "GSTIN is 15 characters starting with the state code." };
  const row = { name: v.name, gstin: v.gstin || null, contact_person: v.contactPerson || null, phone: v.phone || null, email: v.email.toLowerCase() || null, address: v.address || null, notes: v.notes || null, is_active: v.isActive };
  const supabase = await createClient();
  const res = v.id ? await supabase.from("vendors").update(row).eq("id", v.id) : await supabase.from("vendors").insert({ ...row, business_id: ctx.staff.businessId });
  return res.error ? { error: "Couldn't save the vendor." } : done();
}

// ───────── Purchases ─────────

const poLine = z.object({ productId: uuid, qty: z.number().positive(), ratePaise: z.number().int().min(0), gstPct: z.number().min(0).max(40) });

export async function savePurchaseOrder(input: { poId: string | null; branchId: string; vendorId: string; expected: string; notes: string; lines: z.infer<typeof poLine>[] }): Promise<Result> {
  await requireStaff();
  const lines = z.array(poLine).min(1, "Add at least one product.").safeParse(input.lines);
  if (!lines.success) return { error: lines.error.issues[0]?.message ?? "Check the lines." };
  if (!input.vendorId) return { error: "Choose the vendor." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_purchase_order", {
    p_po: (input.poId || null) as string,
    p_branch: uuid.parse(input.branchId),
    p_vendor: uuid.parse(input.vendorId),
    p_expected: (date.safeParse(input.expected).success ? input.expected : null) as string,
    p_notes: input.notes.slice(0, 500),
    p_items: lines.data.map((l) => ({ product_id: l.productId, qty: l.qty, rate_paise: l.ratePaise, gst_pct: l.gstPct })),
  });
  return error || !data ? { error: sopError(error, "Couldn't save the order.") } : done(data);
}

export async function approvePurchaseOrder(poId: string): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("approve_purchase_order", { p_po: uuid.parse(poId) });
  return error ? { error: sopError(error, "Couldn't approve.") } : done();
}

export async function setPurchaseOrderStatus(poId: string, status: "sent" | "cancelled" | "closed" | "draft"): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_purchase_order_status", { p_po: uuid.parse(poId), p_status: status });
  return error ? { error: sopError(error, "Couldn't update the order.") } : done();
}

const receiveLine = z.object({
  productId: uuid,
  poItemId: uuid.nullable(),
  batchNo: z.string().trim().max(40),
  expiry: z.string(),
  qty: z.number().positive("Received quantity must be more than zero."),
  freeQty: z.number().min(0),
  costPaise: z.number().int().min(0),
  gstPct: z.number().min(0).max(40),
  mrpPaise: z.number().int().min(0).nullable(),
});

export async function receiveStock(input: {
  branchId: string;
  vendorId: string | null;
  poId: string | null;
  invoiceNo: string;
  invoiceDate: string;
  notes: string;
  lines: z.infer<typeof receiveLine>[];
  verification: { quantity: boolean; product_details: boolean; batch_expiry: boolean; packaging: boolean };
}): Promise<Result> {
  await requireStaff();
  const lines = z.array(receiveLine).min(1, "Add at least one product.").safeParse(input.lines);
  if (!lines.success) return { error: lines.error.issues[0]?.message ?? "Check the lines." };
  if (Object.values(input.verification).some((x) => !x)) return { error: "Confirm all four receipt checks (SOP 7.3)." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("receive_stock_verified", {
    p_branch: uuid.parse(input.branchId),
    p_vendor: (input.vendorId || null) as string,
    p_po: (input.poId || null) as string,
    p_vendor_invoice_no: input.invoiceNo.slice(0, 60),
    p_vendor_invoice_date: (date.safeParse(input.invoiceDate).success ? input.invoiceDate : null) as string,
    p_notes: input.notes.slice(0, 500),
    p_items: lines.data.map((l) => ({
      product_id: l.productId,
      po_item_id: l.poItemId,
      batch_no: l.batchNo || null,
      expiry: date.safeParse(l.expiry).success ? l.expiry : null,
      qty: l.qty,
      free_qty: l.freeQty,
      cost_paise: l.costPaise,
      gst_pct: l.gstPct,
      mrp_paise: l.mrpPaise,
    })),
    p_verification: input.verification,
  });
  return error || !data ? { error: sopError(error, "Couldn't receive the stock.") } : done(data);
}

// ───────── Transfers ─────────

export async function requestTransfer(fromBranch: string, toBranch: string, lines: { productId: string; qty: number }[], notes: string): Promise<Result> {
  await requireStaff();
  if (fromBranch === toBranch) return { error: "Choose two different branches." };
  if (!lines.length) return { error: "Add at least one product." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("request_stock_transfer", {
    p_from: uuid.parse(fromBranch),
    p_to: uuid.parse(toBranch),
    p_items: lines.map((l) => ({ product_id: uuid.parse(l.productId), qty: l.qty })),
    p_notes: notes.slice(0, 300),
  });
  return error || !data ? { error: sopError(error, "Couldn't send the request.") } : done(data);
}

export async function dispatchTransfer(transferId: string | null, fromBranch: string, toBranch: string, lines: { productId: string; qty: number }[], notes: string): Promise<Result> {
  await requireStaff();
  if (!lines.length) return { error: "Add at least one product." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dispatch_stock_transfer", {
    p_transfer: (transferId || null) as string,
    p_from: uuid.parse(fromBranch),
    p_to: uuid.parse(toBranch),
    p_lines: lines.map((l) => ({ product_id: uuid.parse(l.productId), qty: l.qty })),
    p_notes: notes.slice(0, 300),
  });
  return error || !data ? { error: sopError(error, "Couldn't dispatch.") } : done(data);
}

export async function receiveTransfer(transferId: string, lines: { lineId: string; qty: number; note: string }[]): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("receive_stock_transfer", {
    p_transfer: uuid.parse(transferId),
    p_lines: lines.map((l) => ({ line_id: l.lineId, qty_received: l.qty, note: l.note.slice(0, 300) })),
  });
  return error ? { error: sopError(error, "Couldn't receive the transfer.") } : done();
}

export async function cancelTransfer(transferId: string): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_stock_transfer", { p_transfer: uuid.parse(transferId) });
  return error ? { error: sopError(error, "Couldn't cancel.") } : done();
}

// ───────── Opening stock, stock take, write-off, adjustment ─────────

export async function adjustStock(branchId: string, kind: "opening" | "stock_take" | "writeoff" | "adjustment", reason: string, items: Record<string, unknown>[]): Promise<Result> {
  await requireStaff();
  if (!items.length) return { error: "Add at least one line." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("adjust_stock", { p_branch: uuid.parse(branchId), p_kind: kind, p_reason: reason.slice(0, 300), p_items: items as never });
  return error || !data ? { error: sopError(error, "Couldn't save.") } : done(data);
}

export async function handleStockRequest(requestId: string, status: "ordered" | "issued" | "rejected", note: string): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("handle_stock_request", { p_request: uuid.parse(requestId), p_status: status, p_note: note.slice(0, 300), p_po: null as unknown as string });
  return error ? { error: sopError(error, "Couldn't update the request.") } : done();
}

/** Issues consumables to a person or room (FEFO) — "record stock issued" (SOP 7.3). */
export async function issueStock(input: { branchId: string; lines: { productId: string; qty: number }[]; issuedTo: string; roomId: string; note: string; requestId: string | null }): Promise<Result> {
  await requireStaff();
  const lines = input.lines.filter((l) => l.productId && l.qty > 0);
  if (!lines.length) return { error: "Add at least one product." };
  if (!input.issuedTo && !input.roomId) return { error: "Choose who or which room receives it." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("issue_stock", {
    p_branch: uuid.parse(input.branchId),
    p_items: lines.map((l) => ({ product_id: uuid.parse(l.productId), qty: l.qty })),
    p_issued_to: (input.issuedTo || null) as string,
    p_room: (input.roomId || null) as string,
    p_note: input.note.slice(0, 300),
    p_request: (input.requestId || null) as string,
  });
  return error || !data ? { error: sopError(error, "Couldn't issue the stock.") } : done(data);
}
