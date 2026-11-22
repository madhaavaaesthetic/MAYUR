import "server-only";
import { createClient } from "@/lib/supabase/server";
import { addDays } from "@/lib/time";

export const monthBounds = (month: string) => {
  const from = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y! + 1}-01-01` : `${y}-${String(m! + 1).padStart(2, "0")}-01`;
  return { from, to: addDays(next, -1) };
};

/**
 * Target-vs-achievement figures for a month, per staff member (paise):
 * sales = invoice lines where they are the salesperson; performed = lines they performed + package sessions they recorded
 * (session value = package price ÷ sessions). Voided and retainer invoices are excluded.
 */
export async function achievements(month: string, branchIds: string[]) {
  const { from, to } = monthBounds(month);
  const supabase = await createClient();
  const [{ data: lines }, { data: sessions }] = await Promise.all([
    supabase
      .from("invoice_items")
      .select("total_paise, performed_by, invoices!inner(salesperson_id, invoice_date, status, type, branch_id)")
      .in("invoices.branch_id", branchIds)
      .gte("invoices.invoice_date", from)
      .lte("invoices.invoice_date", to)
      .neq("invoices.status", "void")
      .eq("invoices.type", "tax")
      .limit(50000),
    supabase
      .from("treatment_records")
      .select("performed_by, performed_at, package_instance_sessions!inner(package_instances(price_paise, total_sessions))")
      .in("branch_id", branchIds)
      .gte("performed_at", `${from}T00:00:00+05:30`)
      .lte("performed_at", `${to}T23:59:59+05:30`)
      .limit(20000),
  ]);
  const sales = new Map<string, number>();
  const performed = new Map<string, number>();
  const add = (m: Map<string, number>, k: string | null | undefined, v: number) => k && m.set(k, (m.get(k) ?? 0) + v);
  for (const l of lines ?? []) {
    const inv = l.invoices as unknown as { salesperson_id: string | null };
    add(sales, inv.salesperson_id, l.total_paise);
    add(performed, l.performed_by, l.total_paise);
  }
  for (const s of sessions ?? []) {
    const pi = (s.package_instance_sessions as unknown as { package_instances: { price_paise: number; total_sessions: number } | null })?.package_instances;
    if (pi && pi.total_sessions > 0) add(performed, s.performed_by, Math.round(pi.price_paise / pi.total_sessions));
  }
  return { sales, performed };
}
