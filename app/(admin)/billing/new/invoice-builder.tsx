"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useSubmitKey } from "@/components/use-submit-key";
import { DraftNotice, sendWithDraft, useDraft } from "@/components/drafts";
import { Plus, Search, Trash2 } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { GST_SLABS, LINE_KINDS, REVENUE_SOURCES, type LineKind } from "@/config/billing";
import { GstError } from "@/lib/gst";
import { previewInvoice, type DraftLine } from "@/lib/invoice";
import { formatINR, paiseToRupeesInput, rupeesToPaise } from "@/lib/money";
import { cn, formatPhone } from "@/lib/utils";
import { searchPatients } from "../../appointments/actions";
import { createInvoice, updateInvoice } from "../actions";

export type CatalogItem = {
  kind: LineKind;
  id: string;
  name: string;
  sacCode: string | null;
  gstPct: number;
  prices: Record<string, number>;
  /** A clinic consumable: added as an "other" line, so saving the invoice takes no stock. */
  consumable?: boolean;
};
export type PatientPick = { id: string; code: string; name: string; phone: string | null };

/** Editable row: money fields stay as typed text until the invoice is built. */
type Row = {
  key: string;
  kind: LineKind;
  refId: string | null;
  description: string;
  sacCode: string | null;
  qty: string;
  rate: string;
  discount: string;
  discountKind: "percent" | "amount";
  gstPct: number;
  mode: "incl" | "excl";
  taxable: boolean;
  performedBy: string | null;
};

let seq = 0;
const newKey = () => `l${++seq}`;

function toRow(l: DraftLine): Row {
  return {
    key: newKey(),
    kind: l.kind,
    refId: l.refId,
    description: l.description,
    sacCode: l.sacCode,
    qty: String(l.qty),
    rate: paiseToRupeesInput(l.ratePaise),
    // Carry a quotation's / shop order's discount into the editable row.
    discount: !l.discount ? "" : l.discount.kind === "percent" ? String(l.discount.pct) : paiseToRupeesInput(l.discount.paise),
    discountKind: l.discount?.kind === "amount" ? "amount" : "percent",
    gstPct: l.gstPct,
    mode: l.mode,
    taxable: l.taxable,
    performedBy: l.performedBy,
  };
}

/** Row → DraftLine, or an error message for the first bad field. */
function toDraft(r: Row): DraftLine | string {
  const qty = Number(r.qty);
  if (!(qty > 0)) return `"${r.description || "Line"}": enter a quantity`;
  const rate = rupeesToPaise(r.rate);
  if (rate === null || Number.isNaN(rate)) return `"${r.description || "Line"}": enter a valid rate`;
  let discount: DraftLine["discount"] = null;
  if (r.discount.trim()) {
    if (r.discountKind === "percent") {
      const pct = Number(r.discount);
      if (!(pct >= 0 && pct <= 100)) return `"${r.description}": discount % must be 0–100`;
      discount = { kind: "percent", pct };
    } else {
      const paise = rupeesToPaise(r.discount);
      if (paise === null || Number.isNaN(paise)) return `"${r.description}": enter a valid discount`;
      discount = { kind: "amount", paise };
    }
  }
  return { kind: r.kind, refId: r.refId, description: r.description, sacCode: r.sacCode, qty, ratePaise: rate, discount, gstPct: r.gstPct, mode: r.mode, taxable: r.taxable && r.gstPct > 0, performedBy: r.performedBy };
}

export function InvoiceBuilder(props: {
  branches: { id: string; code: string; name: string }[];
  initialBranchId: string;
  catalog: CatalogItem[];
  /** Clinic consumables (syringes, gauze…) that can be charged to the patient. */
  consumables?: CatalogItem[];
  /** Consumables the treatment record says were used on this visit, offered as one-tap lines. */
  usedConsumables?: { id: string; qty: number }[];
  staff: { id: string; name: string; role: string }[];
  initialPatient: PatientPick | null;
  initialLines: DraftLine[];
  appointmentId: string | null;
  prescriptionId?: string | null;
  quotationId?: string | null;
  shopOrderId?: string | null;
  initialRevenueSource?: string;
  initialSalespersonId: string | null;
  roundToRupee: boolean;
  canOverrideDiscount: boolean;
  /** Editing an existing unpaid invoice: patient and branch stay fixed; saving needs a reason. */
  edit?: { invoiceId: string; number: string; notes: string | null };
}) {
  const [branchId, setBranchId] = useState(props.initialBranchId);
  const [patient, setPatient] = useState<PatientPick | null>(props.initialPatient);
  const [rows, setRows] = useState<Row[]>(() => props.initialLines.map(toRow));
  const [revenueSource, setRevenueSource] = useState(props.initialRevenueSource ?? (props.appointmentId ? "Existing patient" : ""));
  const [salespersonId, setSalespersonId] = useState(props.initialSalespersonId ?? "");
  const [notes, setNotes] = useState(props.edit?.notes ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, startSave] = useTransition();
  const submitKey = useSubmitKey();

  // Unsent bill kept in this tab: leaving for the patient page or another screen and coming back
  // (or a reload) brings it back. Dropped once the bill is created or saved.
  const draft = useDraft(
    props.edit
      ? `bill:edit:${props.edit.invoiceId}`
      : `bill:new:${[props.appointmentId, props.prescriptionId, props.quotationId, props.shopOrderId, props.initialPatient?.id].map((x) => x ?? "").join(":")}`,
    { branchId, patient, rows, revenueSource, salespersonId, notes, reason },
    (d) => {
      if (props.branches.some((b) => b.id === d.branchId)) setBranchId(d.branchId);
      if (!props.edit) setPatient(d.patient);
      setRows(d.rows.map((r) => ({ ...r, key: newKey() }))); // fresh keys: the counter restarts on reload
      setRevenueSource(d.revenueSource);
      setSalespersonId(d.salespersonId);
      setNotes(d.notes);
      setReason(d.reason);
    },
  );

  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const preview = useMemo(() => {
    const drafts = rows.map(toDraft);
    const bad = drafts.find((d): d is string => typeof d === "string");
    if (bad) return { error: bad, totals: null, drafts: null };
    try {
      const good = drafts as DraftLine[];
      return { error: null, totals: previewInvoice(good, { roundToRupee: props.roundToRupee }), drafts: good };
    } catch (e) {
      return { error: e instanceof GstError ? e.message : "Check the lines.", totals: null, drafts: null };
    }
  }, [rows, props.roundToRupee]);

  function addCatalog(c: CatalogItem, qty = 1) {
    setRows((rs) => [
      ...rs,
      toRow({
        kind: c.kind,
        refId: c.consumable ? null : c.id,
        description: c.name,
        sacCode: c.sacCode,
        qty,
        ratePaise: c.prices[branchId] ?? 0,
        discount: null,
        gstPct: c.gstPct,
        mode: "incl",
        taxable: c.gstPct > 0,
        performedBy: null,
      }),
    ]);
  }
  const consumables = props.consumables ?? [];
  const suggested = (props.usedConsumables ?? []).flatMap((u) => {
    const c = consumables.find((x) => x.id === u.id);
    return c && !rows.some((r) => r.kind === "other" && r.description === c.name) ? [{ c, qty: u.qty }] : [];
  });

  function saveEdit() {
    setError(null);
    if (!props.edit || !patient) return;
    if (!rows.length) return setError("Add at least one line.");
    if (!revenueSource) return setError("Choose a revenue source.");
    if (!preview.drafts) return setError(preview.error ?? "Check the lines.");
    if (reason.trim().length < 3) return setError("Say why the bill is being changed.");
    const drafts = preview.drafts;
    const edit = props.edit;
    startSave(async () => {
      const res = await sendWithDraft(draft, () => updateInvoice(edit.invoiceId, reason.trim(), {
        branchId,
        patientId: patient.id,
        appointmentId: props.appointmentId,
        revenueSource,
        salespersonId: salespersonId || null,
        notes: notes.trim() || null,
        lines: drafts,
        payNow: false,
      }));
      if (res?.error) setError(res.error);
    });
  }

  function submit(payNow: boolean) {
    setError(null);
    if (!patient) return setError("Choose the patient.");
    if (!rows.length) return setError("Add at least one line.");
    if (!revenueSource) return setError("Choose a revenue source.");
    if (!preview.drafts) return setError(preview.error ?? "Check the lines.");
    const drafts = preview.drafts;
    startSave(async () => {
      const res = await sendWithDraft(draft, () => createInvoice({
        branchId,
        patientId: patient.id,
        appointmentId: props.appointmentId,
        revenueSource,
        salespersonId: salespersonId || null,
        notes: notes.trim() || null,
        lines: drafts,
        payNow,
        prescriptionId: props.prescriptionId ?? null,
        quotationId: props.quotationId ?? null,
        shopOrderId: props.shopOrderId ?? null,
        submitKey: submitKey.get(),
      }));
      if (res?.error) setError(res.error);
    });
  }

  const t = preview.totals;
  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
      <div className="flex flex-col gap-5">
        <DraftNotice draft={draft} />
        <Card className="grid gap-4 p-5 md:grid-cols-2">
          <PatientPicker patient={patient} onPick={setPatient} locked={!!props.appointmentId || !!props.edit} />
          <Field label="Branch" htmlFor="inv-branch" required>
            <Select id="inv-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)} disabled={!!props.appointmentId || !!props.edit || props.branches.length === 1}>
              {props.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Revenue source" htmlFor="inv-source" required hint="Where this sale came from (sales reports).">
            <Select id="inv-source" value={revenueSource} onChange={(e) => setRevenueSource(e.target.value)}>
              <option value="">Choose…</option>
              {REVENUE_SOURCES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
          <Field label="Salesperson" htmlFor="inv-sales" hint="Gets the sale credit (incentives).">
            <Select id="inv-sales" value={salespersonId} onChange={(e) => setSalespersonId(e.target.value)}>
              <option value="">—</option>
              {props.staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        </Card>

        <Card>
          <CardHeader title="Items" actions={<CatalogPicker catalog={props.catalog} branchId={branchId} onPick={addCatalog} />} />
          {rows.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-text-muted">Search the catalog above, or add a custom line.</p>
          ) : (
            <ul className="divide-y divide-border">
              {rows.map((r, i) => {
                const line = t?.lines[i];
                return (
                  <li key={r.key} className="grid gap-3 px-5 py-4 lg:grid-cols-[1fr_auto]">
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,2.4fr)_70px_110px_150px]">
                      <Field label={LINE_KINDS[r.kind]} htmlFor={`d-${r.key}`}>
                        <Input id={`d-${r.key}`} value={r.description} onChange={(e) => update(r.key, { description: e.target.value })} />
                      </Field>
                      <Field label="Qty" htmlFor={`q-${r.key}`}>
                        <Input id={`q-${r.key}`} inputMode="decimal" value={r.qty} onChange={(e) => update(r.key, { qty: e.target.value })} className="tabular-nums" />
                      </Field>
                      <Field label="Rate (₹)" htmlFor={`r-${r.key}`}>
                        <Input id={`r-${r.key}`} inputMode="decimal" value={r.rate} onChange={(e) => update(r.key, { rate: e.target.value })} className="tabular-nums" />
                      </Field>
                      <Field label="Discount" htmlFor={`x-${r.key}`}>
                        <div className="flex">
                          <Input
                            id={`x-${r.key}`}
                            inputMode="decimal"
                            value={r.discount}
                            placeholder="0"
                            onChange={(e) => update(r.key, { discount: e.target.value })}
                            className="rounded-r-none tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => update(r.key, { discountKind: r.discountKind === "percent" ? "amount" : "percent" })}
                            className="w-10 shrink-0 rounded-r-[var(--radius-control)] border border-l-0 border-border bg-surface-sunken text-sm font-semibold"
                            aria-label={`Discount in ${r.discountKind === "percent" ? "percent" : "rupees"}; click to switch`}
                          >
                            {r.discountKind === "percent" ? "%" : "₹"}
                          </button>
                        </div>
                      </Field>
                      <div className="flex flex-wrap items-end gap-3 sm:col-span-4">
                        <Field label="GST" htmlFor={`g-${r.key}`} className="w-24">
                          <Select id={`g-${r.key}`} value={r.gstPct} onChange={(e) => update(r.key, { gstPct: Number(e.target.value), taxable: Number(e.target.value) > 0 })}>
                            {[...new Set([...GST_SLABS, r.gstPct])].sort((a, b) => a - b).map((g) => (
                              <option key={g} value={g}>
                                {g}%
                              </option>
                            ))}
                          </Select>
                        </Field>
                        <div className="flex h-10 rounded-full bg-surface-sunken p-1 text-xs" role="radiogroup" aria-label="Price includes GST?">
                          {(["incl", "excl"] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              role="radio"
                              aria-checked={r.mode === m}
                              onClick={() => update(r.key, { mode: m })}
                              disabled={r.gstPct === 0}
                              className={cn("rounded-full px-3 font-semibold", r.mode === m ? "bg-surface text-text shadow-sm" : "text-text-muted")}
                            >
                              {m === "incl" ? "Incl. GST" : "+ GST"}
                            </button>
                          ))}
                        </div>
                        <Field label="Done by" htmlFor={`p-${r.key}`} className="min-w-40 flex-1">
                          <Select id={`p-${r.key}`} value={r.performedBy ?? ""} onChange={(e) => update(r.key, { performedBy: e.target.value || null })}>
                            <option value="">—</option>
                            {props.staff.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </Select>
                        </Field>
                      </div>
                    </div>
                    <div className="flex items-start justify-between gap-3 lg:flex-col lg:items-end">
                      <div className="text-right">
                        <p className="text-lg font-semibold tabular-nums text-text">{line ? formatINR(line.totalPaise) : "—"}</p>
                        {line && line.taxPaise > 0 && <p className="text-xs tabular-nums text-text-muted">incl. GST {formatINR(line.taxPaise)}</p>}
                        {line && line.discountPaise > 0 && <p className="text-xs tabular-nums text-status-completed">−{formatINR(line.discountPaise)}</p>}
                      </div>
                      <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} className="rounded-full p-2 text-text-muted hover:bg-blush/50 hover:text-destructive" aria-label="Remove line">
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {suggested.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3 text-sm">
              <span className="text-text-muted">Used in the treatment:</span>
              {suggested.map(({ c, qty }) => (
                <button key={c.id} type="button" onClick={() => addCatalog(c, qty)} className={buttonClass("ghost", "sm")}>
                  <Plus className="size-3.5" aria-hidden /> {c.name} × {qty}
                </button>
              ))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t border-border px-5 py-3">
            {consumables.length > 0 && <CatalogPicker catalog={consumables} branchId={branchId} onPick={addCatalog} placeholder="Add consumable used (syringe, gauze…)" />}
            <button
              type="button"
              onClick={() => setRows((rs) => [...rs, toRow({ kind: "other", refId: null, description: "", sacCode: null, qty: 1, ratePaise: 0, discount: null, gstPct: 18, mode: "incl", taxable: true, performedBy: null })])}
              className={buttonClass("secondary", "sm")}
            >
              <Plus className="size-4" aria-hidden /> Custom line
            </button>
          </div>
        </Card>

        <Card className="p-5">
          <Field label="Notes on the invoice" htmlFor="inv-notes">
            <Textarea id="inv-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
          </Field>
        </Card>
      </div>

      <div className="xl:sticky xl:top-20 xl:self-start">
        <Card className="p-5">
          <h2 className="mb-4 text-base font-semibold text-text">Summary</h2>
          <dl className="flex flex-col gap-2 text-sm">
            <Sum label="Items total" v={t?.grossPaise} />
            {!!t?.discountPaise && <Sum label="Discount" v={-t.discountPaise} />}
            <Sum label="Taxable value" v={t?.taxablePaise} />
            {t?.byRate.filter((r) => r.gstPct > 0).map((r) => (
              <div key={r.gstPct} className="contents">
                <Sum label={`CGST ${r.gstPct / 2}%`} v={r.cgstPaise} muted />
                <Sum label={`SGST ${r.gstPct / 2}%`} v={r.sgstPaise} muted />
              </div>
            ))}
            {!!t?.roundOffPaise && <Sum label="Round off" v={t.roundOffPaise} muted />}
          </dl>
          <div className="mt-4 flex items-baseline justify-between border-t border-border pt-4">
            <span className="font-semibold text-text">Total</span>
            <span className="font-figure text-3xl tabular-nums text-text">{t ? formatINR(t.totalPaise) : "—"}</span>
          </div>
          {(error || (rows.length > 0 && preview.error)) && (
            <div className="mt-4">
              <FormMessage>{error ?? preview.error}</FormMessage>
            </div>
          )}
          {!props.canOverrideDiscount && <p className="mt-3 text-xs text-text-muted">Discounts above the clinic&apos;s limit need a manager.</p>}
          {props.edit ? (
            <div className="mt-4 flex flex-col gap-3">
              <Field label="Why is this bill being changed?" htmlFor="inv-reason" required hint="Kept with the bill's history (e.g. wrong item, discount approved, typing mistake).">
                <Textarea id="inv-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2} />
              </Field>
              <Button type="button" onClick={saveEdit} pending={saving}>
                {saving ? "Saving…" : `Save changes to ${props.edit.number}`}
              </Button>
              <a href={`/billing/${props.edit.invoiceId}`} className={buttonClass("secondary", "md")}>
                Cancel
              </a>
              <p className="text-xs text-text-muted">The invoice number and date stay the same. The patient sees the corrected bill in their portal.</p>
            </div>
          ) : (
          <div className="mt-4 flex flex-col gap-2">
            <Button type="button" onClick={() => submit(true)} disabled={saving}>
              {saving ? "Saving…" : "Create & take payment"}
            </Button>
            <Button type="button" variant="secondary" onClick={() => submit(false)} disabled={saving}>
              Create invoice only
            </Button>
            <p className="text-xs text-text-muted">Next you choose how it&apos;s paid: cash, card, UPI or EMI (Savein, Fibe etc.), or a split of these.</p>
          </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function Sum({ label, v, muted }: { label: string; v: number | undefined; muted?: boolean }) {
  return (
    <div className={cn("flex justify-between", muted ? "text-text-muted" : "text-text")}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{v == null ? "—" : v < 0 ? `−${formatINR(-v)}` : formatINR(v)}</dd>
    </div>
  );
}

function CatalogPicker({
  catalog,
  branchId,
  onPick,
  placeholder = "Add service or package…",
}: {
  catalog: CatalogItem[];
  branchId: string;
  onPick: (c: CatalogItem) => void;
  placeholder?: string;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = useMemo(() => {
    const term = q.trim().toLowerCase();
    return catalog.filter((c) => !term || c.name.toLowerCase().includes(term)).slice(0, 12);
  }, [catalog, q]);
  const pick = (c: CatalogItem) => (onPick(c), setQ(""), setOpen(false), setActive(0));
  // Keyboard: ↑ ↓ to move, Enter adds the highlighted item, Esc closes.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") (e.preventDefault(), setOpen(true), setActive((i) => Math.min(i + 1, matches.length - 1)));
    else if (e.key === "ArrowUp") (e.preventDefault(), setActive((i) => Math.max(i - 1, 0)));
    else if (e.key === "Enter" && matches.length) (e.preventDefault(), pick(matches[Math.min(active, matches.length - 1)]!));
    else if (e.key === "Escape") setOpen(false);
  };
  return (
    <div className="relative w-72 max-w-full">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
      <Input
        value={q}
        onChange={(e) => (setQ(e.target.value), setOpen(true), setActive(0))}
        onKeyDown={onKeyDown}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder={placeholder}
        className="h-9 pl-9"
        aria-label={placeholder}
      />
      {open && matches.length > 0 && (
        <ul className="absolute right-0 z-20 mt-1 max-h-80 w-96 max-w-[90vw] overflow-auto rounded-[var(--radius-control)] border border-border bg-surface shadow-[var(--shadow-pop)]">
          {matches.map((c, i) => {
            const price = c.prices[branchId];
            return (
              <li key={`${c.kind}-${c.id}`}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => pick(c)}
                  className={cn("flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-shell", i === active && "bg-shell")}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-text">{c.name}</span>
                    <span className="text-xs text-text-muted">
                      {c.consumable ? "Consumable" : LINE_KINDS[c.kind]} · GST {c.gstPct}%
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums text-text-muted">{price == null ? "No price" : formatINR(price, { compact: true })}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PatientPicker({ patient, onPick, locked }: { patient: PatientPick | null; onPick: (p: PatientPick | null) => void; locked: boolean }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PatientPick[]>([]);
  const [, startSearch] = useTransition();

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return setResults([]);
    const t = setTimeout(() => startSearch(async () => setResults(await searchPatients(term))), 250);
    return () => clearTimeout(t);
  }, [q]);

  if (patient) {
    return (
      <Field label="Patient" htmlFor="inv-patient" required>
        <div id="inv-patient" className="flex h-10 items-center justify-between rounded-[var(--radius-control)] border border-primary bg-primary-tint px-3 text-sm">
          <span className="truncate">
            <span className="font-semibold">{patient.name}</span> <span className="font-mono text-xs text-text-muted">{patient.code}</span>
          </span>
          {!locked && (
            <button type="button" onClick={() => onPick(null)} className={buttonClass("secondary", "xs")}>
              Change
            </button>
          )}
        </div>
      </Field>
    );
  }
  return (
    <Field label="Patient" htmlFor="inv-patient" required>
      <div className="relative">
        <Input id="inv-patient" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, mobile or MAY- code" autoFocus />
        {results.length > 0 && (
          <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-[var(--radius-control)] border border-border bg-surface shadow-[var(--shadow-pop)]">
            {results.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onPick(r)} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-shell">
                  <span>
                    <span className="font-semibold">{r.name}</span> <span className="font-mono text-xs text-text-muted">{r.code}</span>
                  </span>
                  <span className="tabular-nums text-text-muted">{formatPhone(r.phone)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Field>
  );
}
