"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sopError } from "@/config/sop";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";

type Result = { error?: string; ok?: string };
const uuid = z.string().uuid();
const done = (ok?: string): Result => (revalidatePath("/pharmacy"), { ok });

const itemInput = z.object({
  visible: z.boolean(),
  title: z.string().trim().max(120),
  category: z.string().trim().max(60),
  description: z.string().trim().max(2000),
  sort: z.number().int().min(0).max(9999),
});

/** Publish a product in the patient shop (or hide it). Price and stock come from the product itself. */
export async function saveShopItem(productId: string, raw: z.infer<typeof itemInput>): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "pharmacy", "edit")) return { error: "You can't change the online shop." };
  const parsed = itemInput.safeParse(raw);
  if (!parsed.success) return { error: "Check the fields." };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase
    .from("shop_items")
    .upsert(
      { product_id: uuid.parse(productId), business_id: ctx.staff.businessId, visible: v.visible, title: v.title || null, category: v.category || null, description: v.description || null, sort: v.sort },
      { onConflict: "product_id" },
    );
  return error ? { error: sopError(error, "Couldn't save.") } : done("Saved.");
}

/** Product photo for the shop (JPEG / PNG / WebP up to 2 MB, public bucket). */
export async function uploadShopImage(productId: string, form: FormData): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "pharmacy", "edit")) return { error: "You can't change the online shop." };
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choose a photo." };
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return { error: "Use a JPEG, PNG or WebP photo." };
  if (file.size > 2 * 1024 * 1024) return { error: "The photo must be under 2 MB." };
  const id = uuid.parse(productId);
  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${ctx.staff.businessId}/${id}-${Date.now().toString(36)}.${ext}`;
  const supabase = await createClient();
  const { error: upErr } = await supabase.storage.from("shop-images").upload(path, file, { contentType: file.type, upsert: false });
  if (upErr) return { error: "Couldn't upload the photo." };
  const { error } = await supabase.from("shop_items").upsert({ product_id: id, business_id: ctx.staff.businessId, image_path: path }, { onConflict: "product_id" });
  return error ? { error: "Photo uploaded but couldn't be attached; publish the product first." } : done("Photo saved.");
}

const promoInput = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,20}$/, "Codes are 3–20 letters / numbers."),
  description: z.string().trim().max(200),
  kind: z.enum(["percent", "amount"]),
  value: z.number().positive("Enter the discount."),
  minOrderPaise: z.number().int().min(0),
  maxDiscountPaise: z.number().int().min(0).nullable(),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  usageLimit: z.number().int().min(1).nullable(),
  perPatientLimit: z.number().int().min(1).max(100),
});

export async function savePromo(id: string | null, raw: z.infer<typeof promoInput>): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "pharmacy", "edit")) return { error: "You can't manage promo codes." };
  const parsed = promoInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the promo." };
  const v = parsed.data;
  if (v.kind === "percent" && v.value > 100) return { error: "A percentage can't be above 100." };
  const row = {
    code: v.code,
    description: v.description || null,
    kind: v.kind,
    value: v.value,
    min_order_paise: v.minOrderPaise,
    max_discount_paise: v.maxDiscountPaise,
    starts_on: v.startsOn,
    ends_on: v.endsOn,
    usage_limit: v.usageLimit,
    per_patient_limit: v.perPatientLimit,
  };
  const supabase = await createClient();
  const { error } = id ? await supabase.from("promos").update(row).eq("id", uuid.parse(id)) : await supabase.from("promos").insert({ ...row, business_id: ctx.staff.businessId, created_by: ctx.staff.id });
  if (error) return { error: error.code === "23505" ? "That code already exists." : sopError(error, "Couldn't save the promo.") };
  return done("Saved.");
}

export async function setPromoActive(id: string, active: boolean): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "pharmacy", "edit")) return { error: "You can't manage promo codes." };
  const supabase = await createClient();
  const { error } = await supabase.from("promos").update({ is_active: active }).eq("id", uuid.parse(id));
  return error ? { error: "Couldn't update." } : done();
}

export async function setOrderStatus(id: string, status: "ready" | "cancelled", reason: string): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_shop_order_status", { p_order: uuid.parse(id), p_status: status, p_reason: reason.slice(0, 300) });
  return error ? { error: sopError(error, "Couldn't update the order.") } : done(status === "ready" ? "Marked ready; the patient is notified." : "Order cancelled.");
}
