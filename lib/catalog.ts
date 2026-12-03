// Pure catalog helpers (no "use client", no server imports) so both pages and server actions can use them.

/** "Hydra Facial Plus" → "HYDRA"; "QR678 Neo" → "QR678". The first word that gives at least 2 letters/digits. */
function baseCode(name: string) {
  const words = name.normalize("NFKD").replace(/[̀-ͯ]+/g, "").toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
  const first = words.find((w) => w.length >= 2) ?? words.join("");
  return (first || "ITEM").slice(0, 12);
}

/**
 * A short code that isn't in `taken` (case-insensitive), in the house style: services "HYDRA",
 * packages "PKG-HYDRA" (from their treatment's code when there is one). Clashes get -2, -3, …
 */
export function uniqueCode(base: string, taken: Iterable<string>) {
  const used = new Set([...taken].map((c) => c.toUpperCase()));
  const root = base.toUpperCase().replace(/[^A-Z0-9-]+/g, "").replace(/^-+|-+$/g, "").slice(0, 24) || "ITEM";
  if (!used.has(root)) return root;
  for (let n = 2; ; n++) if (!used.has(`${root}-${n}`)) return `${root}-${n}`;
}

export function serviceCode(name: string, taken: Iterable<string>) {
  return uniqueCode(baseCode(name), taken);
}

export function packageCode(name: string, treatmentCode: string | null, taken: Iterable<string>) {
  return uniqueCode(`PKG-${treatmentCode ?? baseCode(name)}`, taken);
}

/** A new package's session plan: n sessions of its treatment, `gapDays` apart. */
export function packageSessions(treatmentName: string, sessions: number, gapDays: number) {
  return Array.from({ length: sessions }, (_, i) => ({ seq: i + 1, name: `${treatmentName} ${i + 1}`, gapDays: i === 0 ? 0 : gapDays }));
}

/** "4,500" / "₹4500.50" → 450050 paise; "" → null; anything else → NaN. */
export function rupeesToPaise(raw: unknown) {
  const s = String(raw ?? "").replace(/[,\s₹]/g, "");
  if (s === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return Number.NaN;
  return Math.round(Number(s) * 100);
}
