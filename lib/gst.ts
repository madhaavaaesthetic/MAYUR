/**
 * GST engine — the ONLY place invoice tax math happens (docs/IMPLEMENTATION.md §5.2). Pure and unit-tested
 * (tests/gst.test.mts). All amounts are integer paise; rates are percentages (18, 12, 5, 0.25 …).
 *
 * Rules (to be confirmed against the CA test pack):
 *  - Line: gross = qty × rate; discount (₹ or %) comes off gross; the rest is the line amount.
 *  - Exclusive ("excl"): line amount is the taxable value; tax is added on top.
 *  - Inclusive ("incl"): line amount already contains tax; taxable = amount × 100 / (100 + rate).
 *  - Intra-state (default — services are supplied at the clinic): CGST = SGST = taxable × rate/2, each
 *    rounded half-up to the paisa, so the two halves always match on paper. Inter-state: IGST = taxable × rate.
 *  - Inclusive lines keep the customer's price exact: any rounding paisa is absorbed by the taxable value.
 *  - Non-taxable / exempt lines (taxable = false or rate 0) carry no tax.
 *  - Invoice total may be rounded to the nearest rupee (half-up) with an explicit round-off line.
 */

export type GstMode = "incl" | "excl";
export type Discount = { kind: "amount"; paise: number } | { kind: "percent"; pct: number } | null;

export type LineInput = {
  qty: number;
  ratePaise: number;
  discount?: Discount;
  gstPct: number;
  mode: GstMode;
  taxable: boolean;
};

export type LineResult = {
  grossPaise: number;
  discountPaise: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  taxPaise: number;
  totalPaise: number;
  /** Effective rate used (0 for non-taxable lines). */
  gstPct: number;
};

export class GstError extends Error {}

/** Rate as integer basis points (18 → 1800, 0.25 → 25) so all math stays in integers. */
function bp(pct: number) {
  const v = Math.round(pct * 100);
  if (!Number.isFinite(pct) || v < 0 || v > 4000 || Math.abs(v - pct * 100) > 1e-6) throw new GstError(`Invalid GST rate ${pct}`);
  return v;
}

/** round(n × num / den) half-up for non-negative integers, without floating-point error. */
function mulDivRound(n: number, num: number, den: number) {
  const x = BigInt(n) * BigInt(num) * 2n + BigInt(den);
  return Number(x / (2n * BigInt(den)));
}

function assertPaise(v: number, what: string) {
  if (!Number.isSafeInteger(v) || v < 0) throw new GstError(`${what} must be a non-negative whole number of paise`);
}

export function computeLine(line: LineInput, { interState = false }: { interState?: boolean } = {}): LineResult {
  if (!(line.qty > 0) || Math.round(line.qty * 1000) !== line.qty * 1000) throw new GstError("Quantity must be positive (max 3 decimals)");
  assertPaise(line.ratePaise, "Rate");
  // qty may be fractional (e.g. 2.5 ml); gross rounds half-up to the paisa.
  const grossPaise = mulDivRound(line.ratePaise, Math.round(line.qty * 1000), 1000);

  let discountPaise = 0;
  const d = line.discount;
  if (d?.kind === "amount") {
    assertPaise(d.paise, "Discount");
    discountPaise = d.paise;
  } else if (d?.kind === "percent") {
    if (!(d.pct >= 0 && d.pct <= 100)) throw new GstError("Discount % must be between 0 and 100");
    discountPaise = mulDivRound(grossPaise, Math.round(d.pct * 100), 10000);
  }
  if (discountPaise > grossPaise) throw new GstError("Discount can't exceed the line amount");
  const amount = grossPaise - discountPaise;

  const rate = line.taxable ? bp(line.gstPct) : 0;
  if (rate === 0) {
    return { grossPaise, discountPaise, taxablePaise: amount, cgstPaise: 0, sgstPaise: 0, igstPaise: 0, taxPaise: 0, totalPaise: amount, gstPct: 0 };
  }

  let taxable = line.mode === "excl" ? amount : mulDivRound(amount, 10000, 10000 + rate);
  let cgst = 0, sgst = 0, igst = 0;
  const split = () => {
    if (interState) igst = mulDivRound(taxable, rate, 10000);
    else cgst = sgst = mulDivRound(taxable, rate, 20000);
  };
  split();

  if (line.mode === "incl") {
    // Keep the printed price exact: absorb the rounding difference in the taxable value.
    taxable = amount - cgst - sgst - igst;
  }
  const tax = cgst + sgst + igst;
  return { grossPaise, discountPaise, taxablePaise: taxable, cgstPaise: cgst, sgstPaise: sgst, igstPaise: igst, taxPaise: tax, totalPaise: taxable + tax, gstPct: rate / 100 };
}

export type InvoiceTotals = {
  lines: LineResult[];
  grossPaise: number;
  discountPaise: number;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  taxPaise: number;
  /** Signed: between −49 and +50 paise when rounding to the rupee (half-up), else 0. */
  roundOffPaise: number;
  totalPaise: number;
  /** Rate-wise summary for the invoice footer and GSTR-1 exports, ascending by rate. */
  byRate: { gstPct: number; taxablePaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number }[];
};

export function computeInvoice(lines: LineInput[], opts: { interState?: boolean; roundToRupee?: boolean } = {}): InvoiceTotals {
  const results = lines.map((l) => computeLine(l, opts));
  const sum = (k: keyof LineResult) => results.reduce((s, r) => s + r[k], 0);
  const exact = sum("totalPaise");
  const rounded = opts.roundToRupee ? Math.floor((exact + 50) / 100) * 100 : exact;

  const rates = new Map<number, InvoiceTotals["byRate"][number]>();
  for (const r of results) {
    const row = rates.get(r.gstPct) ?? { gstPct: r.gstPct, taxablePaise: 0, cgstPaise: 0, sgstPaise: 0, igstPaise: 0 };
    row.taxablePaise += r.taxablePaise;
    row.cgstPaise += r.cgstPaise;
    row.sgstPaise += r.sgstPaise;
    row.igstPaise += r.igstPaise;
    rates.set(r.gstPct, row);
  }

  return {
    lines: results,
    grossPaise: sum("grossPaise"),
    discountPaise: sum("discountPaise"),
    taxablePaise: sum("taxablePaise"),
    cgstPaise: sum("cgstPaise"),
    sgstPaise: sum("sgstPaise"),
    igstPaise: sum("igstPaise"),
    taxPaise: sum("taxPaise"),
    roundOffPaise: rounded - exact,
    totalPaise: rounded,
    byRate: [...rates.values()].sort((a, b) => a.gstPct - b.gstPct),
  };
}

export type CreditBase = { taxablePaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number; totalPaise: number };
export type CreditSplit = { taxablePaise: number; cgstPaise: number; sgstPaise: number; igstPaise: number; roundOffPaise: number; amountPaise: number };

/**
 * Splits a credit-note amount (GST-inclusive) into taxable value and tax, in proportion to what is
 * still creditable on the invoice (`remaining` = invoice values minus earlier credit notes).
 * Crediting everything that remains reverses all remaining tax exactly (any invoice round-off goes
 * to the note's own round-off), so a fully credited invoice nets to zero on every line of GSTR-1.
 */
export function creditNoteSplit(amountPaise: number, remaining: CreditBase): CreditSplit {
  assertPaise(amountPaise, "Credit amount");
  if (amountPaise === 0) throw new GstError("Credit amount must be more than zero");
  if (amountPaise > remaining.totalPaise) throw new GstError("Credit is more than what's left on the invoice");
  const base = remaining.taxablePaise + remaining.cgstPaise + remaining.sgstPaise + remaining.igstPaise;
  // Everything left (or anything inside a positive round-off): reverse all remaining tax; the rest is round-off.
  if (amountPaise === remaining.totalPaise || amountPaise >= base) {
    return { taxablePaise: remaining.taxablePaise, cgstPaise: remaining.cgstPaise, sgstPaise: remaining.sgstPaise, igstPaise: remaining.igstPaise, roundOffPaise: amountPaise - base, amountPaise };
  }
  const cgst = mulDivRound(remaining.cgstPaise, amountPaise, base);
  const igst = mulDivRound(remaining.igstPaise, amountPaise, base);
  return { taxablePaise: amountPaise - 2 * cgst - igst, cgstPaise: cgst, sgstPaise: cgst, igstPaise: igst, roundOffPaise: 0, amountPaise };
}

/** Intra-state unless both state codes are known and differ (GSTIN's first two digits). */
export function isInterState(supplierStateCode: string | null | undefined, placeOfSupplyStateCode: string | null | undefined) {
  return Boolean(supplierStateCode && placeOfSupplyStateCode && supplierStateCode !== placeOfSupplyStateCode);
}
