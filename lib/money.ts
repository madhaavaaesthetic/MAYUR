/**
 * Money is integer paise everywhere (DB bigint, app number). Format only at the edge.
 * Numbers stay exact up to ₹90 lakh crore (2^53 paise), far beyond any clinic invoice.
 */

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const inrWhole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

/** 450050 → "₹4,500.50"; whole rupees drop the decimals when `compact` is set. */
export function formatINR(paise: number, { compact = false }: { compact?: boolean } = {}) {
  paise = paise + 0; // -0 → 0, never "-₹0.00"
  if (compact && paise % 100 === 0) return inrWhole.format(paise / 100);
  return inr.format(paise / 100);
}

/** "4,500" / "₹4500.5" / " 4500.50 " → 450050; "" → null; anything else (or > 2 decimals, negatives) → NaN. */
export function rupeesToPaise(raw: unknown): number | null {
  const s = String(raw ?? "").replace(/[₹,\s]/g, "");
  if (s === "") return null;
  const m = /^(\d{1,12})(?:\.(\d{1,2}))?$/.exec(s);
  if (!m) return Number.NaN;
  return Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
}

/** 450050 → "4500.50" (for form inputs). */
export const paiseToRupeesInput = (paise: number | null | undefined) => (paise == null ? "" : (paise / 100).toFixed(2).replace(/\.00$/, ""));
