import { claimDrafts, clearDrafts, DRAFT_MAX_AGE_MS, DRAFT_OWNER_KEY, DRAFT_PREFIX, readDraft, removeDraft, stableJson, writeDraft } from "@/lib/draft-store";
import { packageCode, packageSessions, rupeesToPaise, serviceCode, uniqueCode } from "@/lib/catalog";

let pass = 0, fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log("FAIL", label, "\n  got ", JSON.stringify(got), "\n  want", JSON.stringify(want));
};

class Mem {
  m = new Map<string, string>();
  full = false;
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { if (this.full) throw new Error("QuotaExceededError"); this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

// ── drafts ──
const s = new Mem();
const t0 = 1_800_000_000_000;
eq("empty read", readDraft(s, "bill", t0), null);
eq("write ok", writeDraft(s, "bill", { lines: [1, 2] }, t0), true);
eq("read back", readDraft(s, "bill", t0 + 1000)?.data, { lines: [1, 2] });
eq("expired → null", readDraft(s, "bill", t0 + DRAFT_MAX_AGE_MS + 1), null);
eq("expired is removed", s.getItem(DRAFT_PREFIX + "bill"), null);
s.setItem(DRAFT_PREFIX + "junk", "{not json");
eq("junk → null", readDraft(s, "junk", t0), null);
eq("junk removed", s.getItem(DRAFT_PREFIX + "junk"), null);
s.setItem(DRAFT_PREFIX + "old", JSON.stringify({ v: 0, at: t0, data: 1 }));
eq("wrong version → null", readDraft(s, "old", t0), null);
s.setItem(DRAFT_PREFIX + "future", JSON.stringify({ v: 1, at: t0 + 3_600_000, data: 1 }));
eq("from the future → null", readDraft(s, "future", t0), null);

writeDraft(s, "a", 1, t0);
writeDraft(s, "b", 2, t0);
s.setItem("theme", "dark");
claimDrafts(s, "staff-1");
eq("first claim clears drafts from nobody", [readDraft(s, "a", t0), readDraft(s, "b", t0)], [null, null]);
eq("owner set", s.getItem(DRAFT_OWNER_KEY), "staff-1");
writeDraft(s, "a", 1, t0);
claimDrafts(s, "staff-1");
eq("same owner keeps drafts", readDraft(s, "a", t0)?.data, 1);
claimDrafts(s, "staff-2");
eq("other owner drops drafts", readDraft(s, "a", t0), null);
eq("other keys untouched", s.getItem("theme"), "dark");
writeDraft(s, "x", 1, t0);
removeDraft(s, "x");
eq("remove", readDraft(s, "x", t0), null);
writeDraft(s, "y", 1, t0);
clearDrafts(s);
eq("clear", readDraft(s, "y", t0), null);
s.full = true;
eq("quota full → false, no throw", writeDraft(s, "z", 1, t0), false);

eq("stableJson ignores key order", stableJson({ b: 1, a: { d: 1, c: [2, { f: 1, e: 2 }] } }), stableJson({ a: { c: [2, { e: 2, f: 1 }], d: 1 }, b: 1 }));
eq("stableJson sees array order", stableJson([1, 2]) === stableJson([2, 1]), false);

// ── catalog codes ──
eq("service code", serviceCode("Hydra Facial Plus", ["HYDRA"]), "HYDRA-2");
eq("service code free", serviceCode("Microneedling", []), "MICRONEEDLING".slice(0, 12));
eq("service code digits", serviceCode("QR678 Neo", []), "QR678");
eq("service code accents", serviceCode("Crème peel", []), "CREME");
eq("service code skips 1-letter words", serviceCode("A Glow", []), "GLOW");
eq("package code from treatment", packageCode("PRP 6 sessions", "PRP", ["PKG-PRP"]), "PKG-PRP-2");
eq("package code from name", packageCode("Glow Combo", null, []), "PKG-GLOW");
eq("unique is case-insensitive", uniqueCode("abc", ["ABC", "abc-2"]), "ABC-3");
eq("session plan", packageSessions("PRP", 3, 30), [
  { seq: 1, name: "PRP 1", gapDays: 0 },
  { seq: 2, name: "PRP 2", gapDays: 30 },
  { seq: 3, name: "PRP 3", gapDays: 30 },
]);
eq("rupees", [rupeesToPaise("4,500"), rupeesToPaise("₹ 4500.5"), rupeesToPaise(""), Number.isNaN(rupeesToPaise("4.555")), Number.isNaN(rupeesToPaise("-5"))], [450000, 450050, null, true, true]);

console.log(`${pass} passed, ${fail} failed`);
