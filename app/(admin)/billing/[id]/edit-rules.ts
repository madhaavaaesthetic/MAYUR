import "server-only";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

/**
 * Why an invoice can't be edited, or null if it can. Mirrors the checks in public.update_invoice so the
 * Edit button only shows when saving will work (the database still enforces them).
 */
export async function invoiceEditBlock(db: Db, inv: { id: string; status: string; amount_paid_paise: number; credited_paise: number }): Promise<string | null> {
  if (inv.status === "void") return "It has been voided.";
  if (inv.amount_paid_paise !== 0) return "A payment has been taken on it. Issue a credit note instead, or reverse the payment first.";
  if (inv.credited_paise !== 0) return "It has a credit note.";
  const [{ data: items }, { count: links }] = await Promise.all([
    db.from("invoice_items").select("id").eq("invoice_id", inv.id),
    db.from("payment_links").select("id", { count: "exact", head: true }).eq("invoice_id", inv.id).in("status", ["created", "partially_paid"]),
  ]);
  if (links) return "An online payment link is open for it. Cancel the link first.";
  const ids = (items ?? []).map((i) => i.id);
  if (ids.length) {
    const [{ count: pkgs }, { count: paidInc }] = await Promise.all([
      db.from("package_instances").select("id", { count: "exact", head: true }).in("invoice_item_id", ids),
      db.from("commission_entries").select("id", { count: "exact", head: true }).in("invoice_item_id", ids).eq("status", "paid"),
    ]);
    if (pkgs) return "A package was started from it. Void it and bill again instead.";
    if (paidInc) return "Incentives on it were already paid out. Issue a credit note instead.";
  }
  return null;
}
