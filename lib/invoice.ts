import { computeInvoice, type Discount, type GstMode, type LineInput } from "@/lib/gst";
import type { LineKind } from "@/config/billing";

/**
 * One invoice line as the builder edits it and the server receives it. The server recomputes every
 * amount from these inputs with lib/gst.ts — client-side totals are only a preview.
 */
export type DraftLine = {
  kind: LineKind;
  refId: string | null;
  description: string;
  sacCode: string | null;
  qty: number;
  ratePaise: number;
  discount: Discount;
  gstPct: number;
  mode: GstMode;
  taxable: boolean;
  performedBy: string | null;
};

const toGst = (l: DraftLine): LineInput => ({ qty: l.qty, ratePaise: l.ratePaise, discount: l.discount, gstPct: l.gstPct, mode: l.mode, taxable: l.taxable });

export function previewInvoice(lines: DraftLine[], opts: { interState?: boolean; roundToRupee?: boolean } = {}) {
  return computeInvoice(lines.map(toGst), opts);
}

export function discountLabel(d: Discount) {
  if (!d) return null;
  if (d.kind === "percent") return d.pct ? `${d.pct}%` : null;
  return d.paise ? `₹${(d.paise / 100).toLocaleString("en-IN")}` : null;
}

/** Shapes the create_invoice RPC arguments from draft lines (amounts from lib/gst.ts). */
export function invoicePayload(
  lines: DraftLine[],
  header: { branchId: string; patientId: string; appointmentId: string | null; revenueSource: string; salespersonId: string | null; notes: string | null },
  opts: { interState: boolean; roundToRupee: boolean },
) {
  const t = computeInvoice(lines.map(toGst), opts);
  return {
    totals: t,
    p_header: {
      branch_id: header.branchId,
      patient_id: header.patientId,
      appointment_id: header.appointmentId,
      type: "tax",
      revenue_source: header.revenueSource,
      salesperson_id: header.salespersonId,
      notes: header.notes,
      inter_state: opts.interState,
      gross_paise: t.grossPaise,
      discount_paise: t.discountPaise,
      taxable_paise: t.taxablePaise,
      cgst_paise: t.cgstPaise,
      sgst_paise: t.sgstPaise,
      igst_paise: t.igstPaise,
      round_off_paise: t.roundOffPaise,
      total_paise: t.totalPaise,
    },
    p_items: lines.map((l, i) => {
      const r = t.lines[i]!;
      return {
        kind: l.kind,
        ref_id: l.refId,
        description: l.description.trim(),
        sac_code: l.sacCode,
        qty: l.qty,
        rate_paise: l.ratePaise,
        discount_label: discountLabel(l.discount),
        gst_pct: r.gstPct,
        gst_mode: l.mode,
        taxable: l.taxable && r.gstPct > 0,
        gross_paise: r.grossPaise,
        discount_paise: r.discountPaise,
        taxable_paise: r.taxablePaise,
        cgst_paise: r.cgstPaise,
        sgst_paise: r.sgstPaise,
        igst_paise: r.igstPaise,
        total_paise: r.totalPaise,
        performed_by: l.performedBy,
      };
    }),
  };
}

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function below1000(n: number): string {
  const h = Math.floor(n / 100);
  const r = n % 100;
  const rest = r < 20 ? ONES[r]! : `${TENS[Math.floor(r / 10)]}${r % 10 ? ` ${ONES[r % 10]}` : ""}`;
  return [h ? `${ONES[h]} Hundred` : "", rest].filter(Boolean).join(" ");
}
/** 121000 paise → "Rupees One Thousand Two Hundred Ten Only" (Indian lakh/crore grouping). */
export function amountInWords(paise: number) {
  const rupees = Math.floor(paise / 100);
  const p = paise % 100;
  const parts: string[] = [];
  let n = rupees;
  const crore = Math.floor(n / 1e7);
  n %= 1e7;
  const lakh = Math.floor(n / 1e5);
  n %= 1e5;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${crore >= 1000 ? amountInWords(crore * 100).replace(/^Rupees | Only$/g, "") : below1000(crore)} Crore`);
  if (lakh) parts.push(`${below1000(lakh)} Lakh`);
  if (thousand) parts.push(`${below1000(thousand)} Thousand`);
  if (n) parts.push(below1000(n));
  const words = parts.join(" ") || "Zero";
  return `Rupees ${words}${p ? ` and ${below1000(p)} Paise` : ""} Only`;
}
