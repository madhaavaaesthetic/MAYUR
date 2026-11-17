import { can, getStaffContext } from "@/lib/auth/staff";
import { toCsv } from "@/lib/csv";
import { createClient } from "@/lib/supabase/server";
import { zonedToUtcIso, addDays } from "@/lib/time";

/**
 * GET /billing/export?kind=invoices|items|gst|sac|credit_notes|collections&from=YYYY-MM-DD&to=YYYY-MM-DD
 * Accountant CSVs (billing.export). Scope = the branch picked in the top bar, else every branch the user can see.
 * Amounts are in rupees with two decimals. Void invoices are listed in the register but excluded from tax summaries.
 */

const KINDS = ["invoices", "items", "gst", "sac", "credit_notes", "collections"] as const;
type Kind = (typeof KINDS)[number];
const rs = (paise: number | null | undefined) => (paise == null ? "" : (paise / 100).toFixed(2));
const PAGE = 1000;

export async function GET(request: Request) {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Unauthorized", { status: 401 });
  if (!can(ctx, "billing", "export")) return new Response("Forbidden", { status: 403 });

  const url = new URL(request.url);
  const kind = (KINDS as readonly string[]).includes(url.searchParams.get("kind") ?? "") ? (url.searchParams.get("kind") as Kind) : "invoices";
  const isDate = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const from = isDate(url.searchParams.get("from")) ? url.searchParams.get("from")! : new Date().toISOString().slice(0, 8) + "01";
  const to = isDate(url.searchParams.get("to")) ? url.searchParams.get("to")! : new Date().toISOString().slice(0, 10);
  if (to < from) return new Response("'to' is before 'from'", { status: 400 });
  const branchIds = ctx.activeBranch ? [ctx.activeBranch.id] : ctx.branches.map((b) => b.id);
  const supabase = await createClient();

  /** Pages through any query builder factory until exhausted. */
  async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
    const out: T[] = [];
    for (let i = 0; ; i += PAGE) {
      const { data, error } = await page(i, i + PAGE - 1);
      if (error) throw new Error("export query failed");
      out.push(...(data ?? []));
      if (!data || data.length < PAGE) return out;
    }
  }

  let rows: unknown[][];
  try {
    if (kind === "invoices") {
      const data = await all((a, b) =>
        supabase
          .from("invoices")
          .select("number, invoice_date, status, revenue_source, taxable_paise, cgst_paise, sgst_paise, igst_paise, round_off_paise, total_paise, amount_paid_paise, credited_paise, balance_paise, void_reason, branches(code, gstin), patients(code, full_name), salesperson:staff_profiles!invoices_salesperson_id_fkey(full_name)")
          .in("branch_id", branchIds)
          .gte("invoice_date", from)
          .lte("invoice_date", to)
          .order("invoice_date")
          .order("number")
          .range(a, b),
      );
      rows = [["Invoice no", "Date", "Branch", "Branch GSTIN", "Patient code", "Patient", "Status", "Taxable", "CGST", "SGST", "IGST", "Round off", "Total", "Paid", "Credited", "Balance", "Revenue source", "Salesperson", "Void reason"]];
      for (const i of data) {
        const br = i.branches as { code: string; gstin: string | null } | null;
        const p = i.patients as { code: string; full_name: string } | null;
        rows.push([i.number, i.invoice_date, br?.code, br?.gstin, p?.code, p?.full_name, i.status, rs(i.taxable_paise), rs(i.cgst_paise), rs(i.sgst_paise), rs(i.igst_paise), rs(i.round_off_paise), rs(i.total_paise), rs(i.amount_paid_paise), rs(i.credited_paise), rs(i.status === "void" ? 0 : i.balance_paise), i.revenue_source, (i.salesperson as { full_name: string } | null)?.full_name, i.void_reason]);
      }
    } else if (kind === "items" || kind === "sac" || kind === "gst") {
      const data = await all((a, b) =>
        supabase
          .from("invoice_items")
          .select("description, kind, sac_code, qty, rate_paise, discount_paise, gst_pct, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, performer:staff_profiles!invoice_items_performed_by_fkey(full_name), invoices!inner(number, invoice_date, status, branch_id, branches(code, gstin))")
          .in("invoices.branch_id", branchIds)
          .gte("invoices.invoice_date", from)
          .lte("invoices.invoice_date", to)
          .neq("invoices.status", "void")
          .order("id")
          .range(a, b),
      );
      type Inv = { number: string; invoice_date: string; branches: { code: string; gstin: string | null } | null };
      if (kind === "items") {
        rows = [["Invoice no", "Date", "Branch", "Item", "Kind", "SAC/HSN", "Qty", "Rate", "Discount", "GST %", "Taxable", "CGST", "SGST", "IGST", "Line total", "Done by"]];
        for (const it of data) {
          const inv = it.invoices as unknown as Inv;
          rows.push([inv.number, inv.invoice_date, inv.branches?.code, it.description, it.kind, it.sac_code, Number(it.qty), rs(it.rate_paise), rs(it.discount_paise), Number(it.gst_pct), rs(it.taxable_paise), rs(it.cgst_paise), rs(it.sgst_paise), rs(it.igst_paise), rs(it.total_paise), (it.performer as { full_name: string } | null)?.full_name]);
        }
      } else {
        // gst: B2C (unregistered patients) rate-wise per branch GSTIN; sac: SAC/HSN-wise summary.
        const groups = new Map<string, { k: unknown[]; qty: number; taxable: number; cgst: number; sgst: number; igst: number; total: number }>();
        for (const it of data) {
          const inv = it.invoices as unknown as Inv;
          const key = kind === "gst" ? [inv.branches?.gstin ?? inv.branches?.code, Number(it.gst_pct)] : [inv.branches?.gstin ?? inv.branches?.code, it.sac_code ?? "(none)", Number(it.gst_pct)];
          const g = groups.get(JSON.stringify(key)) ?? { k: key, qty: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0 };
          g.qty += Number(it.qty);
          g.taxable += it.taxable_paise;
          g.cgst += it.cgst_paise;
          g.sgst += it.sgst_paise;
          g.igst += it.igst_paise;
          g.total += it.total_paise;
          groups.set(JSON.stringify(key), g);
        }
        rows = kind === "gst"
          ? [["Branch GSTIN", "Place of supply", "GST %", "Taxable value", "CGST", "SGST", "IGST", "Invoice value"]]
          : [["Branch GSTIN", "SAC/HSN", "GST %", "Total qty", "Taxable value", "CGST", "SGST", "IGST", "Total value"]];
        for (const g of [...groups.values()].sort((x, y) => JSON.stringify(x.k).localeCompare(JSON.stringify(y.k)))) {
          const gstin = String(g.k[0] ?? "");
          if (kind === "gst") rows.push([gstin, /^\d{2}/.test(gstin) ? gstin.slice(0, 2) : "", g.k[1], rs(g.taxable), rs(g.cgst), rs(g.sgst), rs(g.igst), rs(g.total)]);
          else rows.push([gstin, g.k[1], g.k[2], g.qty, rs(g.taxable), rs(g.cgst), rs(g.sgst), rs(g.igst), rs(g.total)]);
        }
        rows.push([]);
        rows.push(["Credit notes in this period are in the credit-notes export; subtract them for net tax."]);
      }
    } else if (kind === "credit_notes") {
      const data = await all((a, b) =>
        supabase
          .from("credit_notes")
          .select("number, note_date, reason, taxable_paise, cgst_paise, sgst_paise, igst_paise, round_off_paise, amount_paise, to_due_paise, to_wallet_paise, invoices(number, invoice_date), branches(code, gstin), patients(code, full_name)")
          .in("branch_id", branchIds)
          .gte("note_date", from)
          .lte("note_date", to)
          .order("note_date")
          .order("number")
          .range(a, b),
      );
      rows = [["Credit note no", "Date", "Branch", "Branch GSTIN", "Against invoice", "Invoice date", "Patient code", "Patient", "Reason", "Taxable", "CGST", "SGST", "IGST", "Round off", "Amount", "Adjusted to due", "Refunded to wallet"]];
      for (const c of data) {
        const inv = c.invoices as { number: string; invoice_date: string } | null;
        const br = c.branches as { code: string; gstin: string | null } | null;
        const p = c.patients as { code: string; full_name: string } | null;
        rows.push([c.number, c.note_date, br?.code, br?.gstin, inv?.number, inv?.invoice_date, p?.code, p?.full_name, c.reason, rs(c.taxable_paise), rs(c.cgst_paise), rs(c.sgst_paise), rs(c.igst_paise), rs(c.round_off_paise), rs(c.amount_paise), rs(c.to_due_paise), rs(c.to_wallet_paise)]);
      }
    } else {
      const data = await all((a, b) =>
        supabase
          .from("payments")
          .select("receipt_number, received_at, amount_paise, status, reversal_reason, notes, invoices(number), branches(code), patients(code, full_name), receiver:staff_profiles!payments_received_by_fkey(full_name), payment_splits(method, amount_paise, txn_ref)")
          .in("branch_id", branchIds)
          .gte("received_at", zonedToUtcIso(from, 0, "Asia/Kolkata"))
          .lt("received_at", zonedToUtcIso(addDays(to, 1), 0, "Asia/Kolkata"))
          .order("received_at")
          .range(a, b),
      );
      rows = [["Receipt no", "Received at (IST)", "Branch", "Patient code", "Patient", "Invoice no", "Method", "Amount", "Txn ref", "Status", "Received by", "Notes"]];
      for (const p of data) {
        const at = new Date(p.received_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "short", timeStyle: "short" });
        const pt = p.patients as { code: string; full_name: string } | null;
        for (const s of p.payment_splits as { method: string; amount_paise: number; txn_ref: string | null }[]) {
          rows.push([p.receipt_number, at, (p.branches as { code: string } | null)?.code, pt?.code, pt?.full_name, (p.invoices as { number: string } | null)?.number ?? "(advance → wallet)", s.method, rs(s.amount_paise), s.txn_ref, p.status === "reversed" ? `reversed: ${p.reversal_reason}` : "completed", (p.receiver as { full_name: string } | null)?.full_name, p.notes]);
        }
      }
    }
  } catch {
    return new Response("Export failed", { status: 500 });
  }

  const scope = ctx.activeBranch ? ctx.activeBranch.code : "all";
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="mayur-${kind.replace("_", "-")}-${scope}-${from}-to-${to}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
