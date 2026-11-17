"use server";

import { revalidatePath } from "next/cache";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";

export type CatalogState = { error?: string; ok?: string };

/** "4,500" / "4500.50" → 450050 paise; "" → null; invalid → NaN */
function rupeesToPaise(raw: FormDataEntryValue | null) {
  const s = String(raw ?? "").replace(/[,\s₹]/g, "");
  if (s === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return Number.NaN;
  return Math.round(Number(s) * 100);
}

export async function saveCatalog(kind: "service" | "package", _prev: CatalogState, formData: FormData): Promise<CatalogState> {
  const ctx = await requireStaff();
  if (!can(ctx, "catalog", "edit")) return { error: "You don't have permission to edit services or prices." };

  const ids = formData.getAll("id").map(String);
  const branchIds = ctx.branches.map((b) => b.id);
  const supabase = await createClient();

  const upserts: { id: string; branch_id: string; price_paise: number }[] = [];
  const removals: { id: string; branch_id: string }[] = [];
  const rowUpdates: { id: string; values: { gst_rate: number; is_active: boolean; duration_minutes?: number } }[] = [];

  for (const id of ids) {
    const gst = Number(formData.get(`gst_${id}`));
    if (!Number.isFinite(gst) || gst < 0 || gst > 40) return { error: "GST rate must be between 0 and 40%." };
    const values: { gst_rate: number; is_active: boolean; duration_minutes?: number } = { gst_rate: gst, is_active: formData.get(`active_${id}`) === "on" };
    if (kind === "service") {
      const minutes = Number(formData.get(`duration_${id}`));
      if (!Number.isInteger(minutes) || minutes < 5 || minutes > 720) return { error: "Duration must be 5–720 minutes." };
      values.duration_minutes = minutes;
    }
    rowUpdates.push({ id, values });

    for (const branchId of branchIds) {
      const paise = rupeesToPaise(formData.get(`price_${id}_${branchId}`));
      if (Number.isNaN(paise)) return { error: "Prices must be numbers in rupees, e.g. 4500 or 4500.50." };
      if (paise === null) removals.push({ id, branch_id: branchId });
      else upserts.push({ id, branch_id: branchId, price_paise: paise });
    }
  }

  for (const u of rowUpdates) {
    const { error } =
      kind === "service"
        ? await supabase.from("services").update(u.values).eq("id", u.id)
        : await supabase.from("packages").update({ gst_rate: u.values.gst_rate, is_active: u.values.is_active }).eq("id", u.id);
    if (error) return { error: "Couldn't save the changes." };
  }
  if (upserts.length) {
    const { error } =
      kind === "service"
        ? await supabase
            .from("service_branch_prices")
            .upsert(upserts.map((u) => ({ service_id: u.id, branch_id: u.branch_id, price_paise: u.price_paise })), { onConflict: "service_id,branch_id" })
        : await supabase
            .from("package_branch_prices")
            .upsert(upserts.map((u) => ({ package_id: u.id, branch_id: u.branch_id, price_paise: u.price_paise })), { onConflict: "package_id,branch_id" });
    if (error) return { error: "Couldn't save the prices." };
  }
  for (const r of removals) {
    if (kind === "service") await supabase.from("service_branch_prices").delete().eq("service_id", r.id).eq("branch_id", r.branch_id);
    else await supabase.from("package_branch_prices").delete().eq("package_id", r.id).eq("branch_id", r.branch_id);
  }

  revalidatePath("/catalog");
  revalidatePath("/dashboard");
  return { ok: `${kind === "service" ? "Services" : "Packages"} saved.` };
}
