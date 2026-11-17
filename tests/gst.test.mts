import { computeInvoice, computeLine, creditNoteSplit, GstError, isInterState, type LineInput } from "@/lib/gst";
import { formatINR, paiseToRupeesInput, rupeesToPaise } from "@/lib/money";

let pass = 0, fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log("FAIL", label, "\n  got ", JSON.stringify(got), "\n  want", JSON.stringify(want));
};
const throws = (label: string, fn: () => unknown) => {
  try {
    fn();
    fail++;
    console.log("FAIL", label, "(did not throw)");
  } catch (e) {
    e instanceof GstError ? pass++ : (fail++, console.log("FAIL", label, "wrong error", e));
  }
};
const pick = (r: ReturnType<typeof computeLine>) => [r.taxablePaise, r.cgstPaise, r.sgstPaise, r.igstPaise, r.totalPaise];
const L = (o: Partial<LineInput>): LineInput => ({ qty: 1, ratePaise: 0, gstPct: 18, mode: "excl", taxable: true, ...o });

// ── Exclusive / inclusive basics (₹1,000 + 18% ⇄ ₹1,180 incl.) ──
eq("excl 18% ₹1000", pick(computeLine(L({ ratePaise: 100000 }))), [100000, 9000, 9000, 0, 118000]);
eq("incl 18% ₹1180", pick(computeLine(L({ ratePaise: 118000, mode: "incl" }))), [100000, 9000, 9000, 0, 118000]);

// ── Inclusive price that doesn't divide cleanly: price stays exact, taxable absorbs the paisa ──
// 99900 × 100/118 = 84661.02 → 84661; CGST = SGST = 84661 × 9% = 7619.49 → 7619; taxable = 99900 − 15238 = 84662
eq("incl 18% ₹999", pick(computeLine(L({ ratePaise: 99900, mode: "incl" }))), [84662, 7619, 7619, 0, 99900]);

// ── Discounts ──
const disc = computeLine(L({ qty: 2, ratePaise: 450000, discount: { kind: "percent", pct: 10 } }));
eq("10% off 2 × ₹4500 excl", [disc.grossPaise, disc.discountPaise, ...pick(disc)], [900000, 90000, 810000, 72900, 72900, 0, 955800]);
eq("₹ discount", computeLine(L({ ratePaise: 100000, discount: { kind: "amount", paise: 20000 }, gstPct: 0, taxable: false })).totalPaise, 80000);
eq("33.33% of ₹10 rounds half-up", computeLine(L({ ratePaise: 1000, discount: { kind: "percent", pct: 33.33 }, taxable: false })).discountPaise, 333);
eq("100% discount → zero line", pick(computeLine(L({ ratePaise: 50000, discount: { kind: "percent", pct: 100 } }))), [0, 0, 0, 0, 0]);
throws("discount above line amount", () => computeLine(L({ ratePaise: 1000, discount: { kind: "amount", paise: 1001 } })));
throws("discount % above 100", () => computeLine(L({ ratePaise: 1000, discount: { kind: "percent", pct: 101 } })));

// ── Non-taxable / exempt ──
eq("non-taxable ignores rate", pick(computeLine(L({ ratePaise: 50000, taxable: false }))), [50000, 0, 0, 0, 50000]);
eq("0% rate", pick(computeLine(L({ ratePaise: 50000, gstPct: 0 }))), [50000, 0, 0, 0, 50000]);
eq("non-taxable reports rate 0", computeLine(L({ ratePaise: 50000, taxable: false })).gstPct, 0);

// ── Inter-state (IGST) ──
eq("igst 12% 3 × ₹250.50", pick(computeLine(L({ qty: 3, ratePaise: 25050, gstPct: 12 }), { interState: true })), [75150, 0, 0, 9018, 84168]);
eq("igst incl 18% ₹1180", pick(computeLine(L({ ratePaise: 118000, mode: "incl" }), { interState: true })), [100000, 0, 0, 18000, 118000]);

// ── Rounding: half-up to the paisa, halves always equal ──
eq("5% ₹10.01", pick(computeLine(L({ ratePaise: 1001, gstPct: 5 }))), [1001, 25, 25, 0, 1051]);
eq("18% on 50 paise: 4.5 → 5 each", pick(computeLine(L({ ratePaise: 50 }))), [50, 5, 5, 0, 60]);
eq("0.25% rate", pick(computeLine(L({ ratePaise: 100000, gstPct: 0.25 }))), [100000, 125, 125, 0, 100250]);
eq("fractional qty 2.5 × ₹333.33", computeLine(L({ qty: 2.5, ratePaise: 33333, taxable: false })).grossPaise, 83333);
throws("rate with 3 decimals", () => computeLine(L({ ratePaise: 100, gstPct: 18.555 })));
throws("rate above 40%", () => computeLine(L({ ratePaise: 100, gstPct: 41 })));
throws("zero qty", () => computeLine(L({ qty: 0, ratePaise: 100 })));
throws("fractional paise rate", () => computeLine(L({ ratePaise: 10.5 })));
throws("negative rate", () => computeLine(L({ ratePaise: -1 })));

// Every incl line: taxable + tax === price, for a sweep of awkward prices and rates.
let inclOk = true;
for (const rate of [5, 12, 18, 28]) for (let p = 1; p < 5000; p += 7) {
  const r = computeLine(L({ ratePaise: p, gstPct: rate, mode: "incl" }));
  if (r.totalPaise !== p || r.cgstPaise !== r.sgstPaise || r.taxablePaise < 0) inclOk = false;
}
eq("incl sweep keeps price exact", inclOk, true);

// ── Invoice totals, round-off, rate-wise summary ──
const inv = computeInvoice(
  [L({ ratePaise: 99900, mode: "incl" }), L({ ratePaise: 1001, gstPct: 5 }), L({ ratePaise: 20000, taxable: false })],
  { roundToRupee: true },
);
eq("invoice exact sum 120951 → ₹1210", [inv.totalPaise, inv.roundOffPaise], [121000, 49]);
eq("invoice tax", [inv.taxablePaise, inv.cgstPaise, inv.sgstPaise, inv.taxPaise], [105663, 7644, 7644, 15288]);
eq("by rate", inv.byRate.map((r) => [r.gstPct, r.taxablePaise, r.cgstPaise]), [[0, 20000, 0], [5, 1001, 25], [18, 84662, 7619]]);
eq("round down", computeInvoice([L({ ratePaise: 100949, taxable: false })], { roundToRupee: true }).roundOffPaise, -49);
eq("round half up", computeInvoice([L({ ratePaise: 100950, taxable: false })], { roundToRupee: true }).totalPaise, 101000);
eq("no rounding by default", computeInvoice([L({ ratePaise: 100949, taxable: false })]).totalPaise, 100949);
eq("empty invoice", [computeInvoice([]).totalPaise, computeInvoice([]).byRate.length], [0, 0]);


// ── Credit notes ──
// Invoice from above: taxable 105663, CGST 7644, SGST 7644, round-off +49, total 121000 (base 120951).
const rem = { taxablePaise: 105663, cgstPaise: 7644, sgstPaise: 7644, igstPaise: 0, totalPaise: 121000 };
const cpick = (c: ReturnType<typeof creditNoteSplit>) => [c.taxablePaise, c.cgstPaise, c.sgstPaise, c.igstPaise, c.roundOffPaise];
eq("full credit reverses all tax", cpick(creditNoteSplit(121000, rem)), [105663, 7644, 7644, 0, 49]);
eq("credit inside round-off", cpick(creditNoteSplit(120980, rem)), [105663, 7644, 7644, 0, 29]);
// 50000 of 120951: CGST = 7644 × 50000/120951 = 3159.95 → 3160; taxable = 50000 − 6320 = 43680
eq("partial proportional", cpick(creditNoteSplit(50000, rem)), [43680, 3160, 3160, 0, 0]);
const c1 = creditNoteSplit(50000, rem);
const rem2 = { taxablePaise: rem.taxablePaise - c1.taxablePaise, cgstPaise: rem.cgstPaise - c1.cgstPaise, sgstPaise: rem.sgstPaise - c1.sgstPaise, igstPaise: 0, totalPaise: rem.totalPaise - c1.amountPaise };
const c2 = creditNoteSplit(rem2.totalPaise, rem2);
eq("two notes net to the invoice", [c1.taxablePaise + c2.taxablePaise, c1.cgstPaise + c2.cgstPaise, c1.roundOffPaise + c2.roundOffPaise], [105663, 7644, 49]);
eq("igst credit", cpick(creditNoteSplit(59000, { taxablePaise: 100000, cgstPaise: 0, sgstPaise: 0, igstPaise: 18000, totalPaise: 118000 })), [50000, 0, 0, 9000, 0]);
eq("negative round-off full credit", cpick(creditNoteSplit(100900, { taxablePaise: 85508, cgstPaise: 7696, sgstPaise: 7696, igstPaise: 0, totalPaise: 100900 })), [85508, 7696, 7696, 0, 0]);
throws("credit above remaining", () => creditNoteSplit(121001, rem));
throws("zero credit", () => creditNoteSplit(0, rem));

// ── Place of supply ──
eq("same state", isInterState("21", "21"), false);
eq("different state", isInterState("21", "27"), true);
eq("unknown → intra", isInterState(null, "27"), false);

// ── Money helpers ──
eq("parse 4,500", rupeesToPaise("4,500"), 450000);
eq("parse ₹ 12.05", rupeesToPaise("₹ 12.05"), 1205);
eq("parse 4500.5", rupeesToPaise("4500.5"), 450050);
eq("parse empty", rupeesToPaise(""), null);
eq("parse 3 decimals", Number.isNaN(rupeesToPaise("1.234")), true);
eq("parse negative", Number.isNaN(rupeesToPaise("-5")), true);
eq("format", formatINR(450050), "₹4,500.50");
eq("format compact", formatINR(450000, { compact: true }), "₹4,500");
eq("format lakh grouping", formatINR(12345678900), "₹12,34,56,789.00");
eq("input value", [paiseToRupeesInput(450000), paiseToRupeesInput(450050), paiseToRupeesInput(null)], ["4500", "4500.50", ""]);

console.log(`${pass} passed, ${fail} failed`);
