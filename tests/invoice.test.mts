import { amountInWords, invoicePayload, type DraftLine } from "@/lib/invoice";

let pass = 0, fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log("FAIL", label, "\n  got ", JSON.stringify(got), "\n  want", JSON.stringify(want));
};

eq("words 1210", amountInWords(121000), "Rupees One Thousand Two Hundred Ten Only");
eq("words paise", amountInWords(10050), "Rupees One Hundred and Fifty Paise Only");
eq("words crore/lakh", amountInWords(12345678989), "Rupees Twelve Crore Thirty Four Lakh Fifty Six Thousand Seven Hundred Eighty Nine and Eighty Nine Paise Only");
eq("words zero", amountInWords(0), "Rupees Zero Only");
eq("words crore", amountInWords(250000000_00), "Rupees Twenty Five Crore Only");

const L = (o: Partial<DraftLine>): DraftLine => ({ kind: "service", refId: null, description: "X", sacCode: null, qty: 1, ratePaise: 0, discount: null, gstPct: 18, mode: "incl", taxable: true, performedBy: null, ...o });
const hdr = { branchId: "b", patientId: "p", appointmentId: null, revenueSource: "Walk-in", salespersonId: null, notes: null };
const pay = invoicePayload(
  [L({ ratePaise: 99900 }), L({ kind: "consultation", ratePaise: 20000, taxable: false }), L({ kind: "product", ratePaise: 1001, gstPct: 5, mode: "excl" })],
  hdr,
  { interState: false, roundToRupee: true },
);
// Same numbers the database rollback test accepted.
eq("header", [pay.p_header.gross_paise, pay.p_header.taxable_paise, pay.p_header.cgst_paise, pay.p_header.round_off_paise, pay.p_header.total_paise], [120901, 105663, 7644, 49, 121000]);
eq("non-taxable line stored as 0%", [pay.p_items[1]!.gst_pct, pay.p_items[1]!.taxable], [0, false]);
eq("discount label", invoicePayload([L({ ratePaise: 1000, discount: { kind: "percent", pct: 10 } })], hdr, { interState: false, roundToRupee: false }).p_items[0]!.discount_label, "10%");

console.log(`${pass} passed, ${fail} failed`);
