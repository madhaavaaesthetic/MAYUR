"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button, buttonClass, iconButtonClass } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { formatINR, paiseToRupeesInput, rupeesToPaise } from "@/lib/money";
import { PAY_METHODS } from "@/config/payroll";
import { createRun, deleteRun, finalizeRun, paySlips, saveSalary, updateSlip } from "./actions";

type Msg = { tone: "error" | "success"; text: string } | null;
const toPaise = (v: string) => {
  const p = rupeesToPaise(v || "0");
  return p === null || Number.isNaN(p) ? NaN : p;
};
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });


// ───────────── Salary profile ─────────────

export type SalaryInitial = {
  effectiveFrom: string;
  monthlyGrossPaise: number;
  pfPaise: number;
  esiPaise: number;
  professionalTaxPaise: number;
  tdsPaise: number;
  payMethod: keyof typeof PAY_METHODS;
  bankName: string;
  bankAccount: string;
  bankIfsc: string;
  upiId: string;
  pan: string;
  uan: string;
  notes: string;
};

export function SalaryForm({ staffId, staffName, initial, onDone }: { staffId: string; staffName: string; initial: SalaryInitial | null; onDone?: () => void }) {
  const router = useRouter();
  const [v, setV] = useState({
    effectiveFrom: initial?.effectiveFrom ?? today(),
    gross: initial ? paiseToRupeesInput(initial.monthlyGrossPaise) : "",
    pf: initial?.pfPaise ? paiseToRupeesInput(initial.pfPaise) : "",
    esi: initial?.esiPaise ? paiseToRupeesInput(initial.esiPaise) : "",
    pt: initial?.professionalTaxPaise ? paiseToRupeesInput(initial.professionalTaxPaise) : "",
    tds: initial?.tdsPaise ? paiseToRupeesInput(initial.tdsPaise) : "",
    payMethod: initial?.payMethod ?? ("bank" as keyof typeof PAY_METHODS),
    bankName: initial?.bankName ?? "",
    bankAccount: initial?.bankAccount ?? "",
    bankIfsc: initial?.bankIfsc ?? "",
    upiId: initial?.upiId ?? "",
    pan: initial?.pan ?? "",
    uan: initial?.uan ?? "",
    notes: initial?.notes ?? "",
  });
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((x) => ({ ...x, [k]: e.target.value }));
  const id = (k: string) => `sal-${staffId.slice(0, 8)}-${k}`;
  const gross = toPaise(v.gross);
  const ded = [v.pf, v.esi, v.pt, v.tds].map(toPaise).reduce((a, b) => a + (Number.isNaN(b) ? 0 : b), 0);

  const save = () => {
    const nums = { monthlyGrossPaise: toPaise(v.gross), pfPaise: toPaise(v.pf), esiPaise: toPaise(v.esi), professionalTaxPaise: toPaise(v.pt), tdsPaise: toPaise(v.tds) };
    if (!v.gross.trim() || Object.values(nums).some(Number.isNaN)) return setMsg({ tone: "error", text: "Check the amounts (rupees, e.g. 25000)." });
    setMsg(null);
    start(async () => {
      const r = await saveSalary({
        staffId,
        effectiveFrom: v.effectiveFrom,
        ...nums,
        payMethod: v.payMethod,
        bankName: v.bankName,
        bankAccount: v.bankAccount.replace(/\s/g, ""),
        bankIfsc: v.bankIfsc,
        upiId: v.upiId,
        pan: v.pan,
        uan: v.uan,
        notes: v.notes,
      });
      setMsg(r.error ? { tone: "error", text: r.error } : { tone: "success", text: r.ok ?? "Saved." });
      if (!r.error) {
        router.refresh();
        onDone?.();
      }
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Monthly salary (gross, ₹)" htmlFor={id("gross")} required hint="Per-day pay = this ÷ 30">
          <Input id={id("gross")} inputMode="decimal" value={v.gross} onChange={set("gross")} className="tabular-nums" />
        </Field>
        <Field label="Effective from" htmlFor={id("from")} required hint="A new date keeps the old salary in history">
          <Input id={id("from")} type="date" value={v.effectiveFrom} onChange={set("effectiveFrom")} />
        </Field>
      </div>
      <fieldset className="grid gap-3 rounded-[var(--radius-control)] border border-border p-3 sm:grid-cols-4">
        <legend className="px-1 text-xs font-semibold text-text-muted">Monthly deductions (₹, optional)</legend>
        <Field label="PF" htmlFor={id("pf")}>
          <Input id={id("pf")} inputMode="decimal" value={v.pf} onChange={set("pf")} className="tabular-nums" />
        </Field>
        <Field label="ESI" htmlFor={id("esi")}>
          <Input id={id("esi")} inputMode="decimal" value={v.esi} onChange={set("esi")} className="tabular-nums" />
        </Field>
        <Field label="Prof. tax" htmlFor={id("pt")}>
          <Input id={id("pt")} inputMode="decimal" value={v.pt} onChange={set("pt")} className="tabular-nums" />
        </Field>
        <Field label="TDS" htmlFor={id("tds")}>
          <Input id={id("tds")} inputMode="decimal" value={v.tds} onChange={set("tds")} className="tabular-nums" />
        </Field>
      </fieldset>
      {!Number.isNaN(gross) && gross > 0 && (
        <p className="text-xs text-text-muted">
          Full month: {formatINR(gross)} − {formatINR(ded)} = <span className="font-semibold text-text">{formatINR(gross - ded)}</span> take-home · {formatINR(Math.round(gross / 30))} a day
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Paid by" htmlFor={id("method")}>
          <Select id={id("method")} value={v.payMethod} onChange={set("payMethod")}>
            {Object.entries(PAY_METHODS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        {v.payMethod === "bank" && (
          <>
            <Field label="Account number" htmlFor={id("acc")}>
              <Input id={id("acc")} inputMode="numeric" autoComplete="off" value={v.bankAccount} onChange={set("bankAccount")} className="tabular-nums" />
            </Field>
            <Field label="IFSC" htmlFor={id("ifsc")}>
              <Input id={id("ifsc")} autoComplete="off" value={v.bankIfsc} onChange={set("bankIfsc")} className="uppercase" />
            </Field>
            <Field label="Bank name" htmlFor={id("bank")} className="sm:col-span-3">
              <Input id={id("bank")} value={v.bankName} onChange={set("bankName")} />
            </Field>
          </>
        )}
        {v.payMethod === "upi" && (
          <Field label="UPI ID" htmlFor={id("upi")} className="sm:col-span-2">
            <Input id={id("upi")} autoComplete="off" value={v.upiId} onChange={set("upiId")} placeholder="name@bank" />
          </Field>
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="PAN" htmlFor={id("pan")} hint="Optional · for TDS">
          <Input id={id("pan")} autoComplete="off" value={v.pan} onChange={set("pan")} className="uppercase" maxLength={10} />
        </Field>
        <Field label="UAN (PF)" htmlFor={id("uan")} hint="Optional · 12 digits">
          <Input id={id("uan")} inputMode="numeric" autoComplete="off" value={v.uan} onChange={set("uan")} maxLength={12} />
        </Field>
      </div>
      <Field label="Notes" htmlFor={id("notes")}>
        <Input id={id("notes")} value={v.notes} onChange={set("notes")} maxLength={500} />
      </Field>
      <Button type="button" onClick={save} pending={pending} className="self-start">
        {pending ? "Saving…" : `Save salary for ${staffName.split(" ")[0]}`}
      </Button>
    </div>
  );
}

export function SalaryEditor({ staffId, staffName, initial }: { staffId: string; staffName: string; initial: SalaryInitial | null }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen((o) => !o)} className={buttonClass(initial ? "secondary" : "primary", "sm")} aria-expanded={open}>
        {open ? "Close" : initial ? "Change" : "Set salary"}
      </button>
      {open && (
        <div className="mt-3 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
          <SalaryForm staffId={staffId} staffName={staffName} initial={initial} onDone={() => setOpen(false)} />
        </div>
      )}
    </div>
  );
}

// ───────────── Runs ─────────────

export function NewRunForm({ branchId, suggestedStart }: { branchId: string; suggestedStart: string }) {
  const [startDate, setStartDate] = useState(suggestedStart);
  const [payDate, setPayDate] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const end = startDate ? new Date(new Date(`${startDate}T12:00:00Z`).getTime() + 29 * 86400000) : null;
  return (
    <div className="flex flex-col gap-3">
      {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="Cycle starts" htmlFor="run-start" required hint={end ? `Ends ${end.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })} (30 days)` : undefined}>
          <Input id="run-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
        </Field>
        <Field label="Pay date" htmlFor="run-pay" hint="Optional">
          <Input id="run-pay" type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
        </Field>
        <Button
          type="button"
          pending={pending}
          onClick={() =>
            start(async () => {
              const r = await createRun(branchId, startDate, payDate || null);
              if (r?.error) setMsg({ tone: "error", text: r.error });
            })
          }
        >
          {pending ? "Preparing…" : "Prepare payslips"}
        </Button>
      </div>
    </div>
  );
}

export function RunActions({ runId, status, canEdit, canApprove }: { runId: string; status: string; canEdit: boolean; canApprove: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<Msg>(null);
  const [confirm, setConfirm] = useState<"finalize" | "delete" | null>(null);
  const [pending, start] = useTransition();
  const go = (fn: () => Promise<{ error?: string; ok?: string }>) =>
    start(async () => {
      const r = await fn();
      setConfirm(null);
      setMsg(r?.error ? { tone: "error", text: r.error } : r?.ok ? { tone: "success", text: r.ok } : null);
      router.refresh();
    });
  if (status !== "draft") return msg ? <FormMessage tone={msg.tone}>{msg.text}</FormMessage> : null;
  return (
    <div className="flex flex-col items-end gap-2">
      {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
      {confirm ? (
        <div className="flex flex-wrap items-center justify-end gap-2 rounded-[var(--radius-control)] border border-border bg-surface px-3 py-2 text-sm">
          <span>{confirm === "finalize" ? "Lock these payslips and show them to staff?" : "Delete this draft payroll?"}</span>
          <Button type="button" size="sm" variant={confirm === "delete" ? "danger" : "primary"} pending={pending} onClick={() => go(() => (confirm === "finalize" ? finalizeRun(runId) : deleteRun(runId)))}>
            {confirm === "finalize" ? "Finalise" : "Delete"}
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => setConfirm(null)} disabled={pending}>
            Cancel
          </Button>
        </div>
      ) : (
        <div className="flex gap-2">
          {canEdit && (
            <Button type="button" size="sm" variant="secondary" onClick={() => setConfirm("delete")}>
              Delete draft
            </Button>
          )}
          {canApprove && (
            <Button type="button" size="sm" onClick={() => setConfirm("finalize")}>
              Finalise payroll
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function PayForm({ runId, slipId, label, defaultMethod }: { runId: string; slipId: string | null; label: string; defaultMethod?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [paidOn, setPaidOn] = useState(today());
  const [method, setMethod] = useState(defaultMethod ?? "bank");
  const [ref, setRef] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();
  const key = slipId ?? "all";
  if (!open) {
    return (
      <div className="flex flex-col items-end gap-1">
        {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
        <button type="button" onClick={() => setOpen(true)} className={buttonClass(slipId ? "secondary" : "primary", "sm")}>
          {label}
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-border bg-surface p-3">
      {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label="Paid on" htmlFor={`paid-${key}`}>
          <Input id={`paid-${key}`} type="date" value={paidOn} max={today()} onChange={(e) => setPaidOn(e.target.value)} />
        </Field>
        <Field label="How" htmlFor={`how-${key}`}>
          <Select id={`how-${key}`} value={method} onChange={(e) => setMethod(e.target.value)}>
            {Object.entries(PAY_METHODS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={method === "cheque" ? "Cheque no." : "UTR / reference"} htmlFor={`ref-${key}`} required={method !== "cash"}>
          <Input id={`ref-${key}`} value={ref} onChange={(e) => setRef(e.target.value)} maxLength={80} />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          pending={pending}
          onClick={() =>
            start(async () => {
              const r = await paySlips(runId, slipId, paidOn, method, ref);
              setMsg(r.error ? { tone: "error", text: r.error } : { tone: "success", text: r.ok ?? "Saved." });
              if (!r.error) {
                setOpen(false);
                router.refresh();
              }
            })
          }
        >
          Mark paid
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

// ───────────── Payslip editor (draft runs) ─────────────

type Line = { label: string; amount: string };

/** Named money lines (additions / deductions). Top-level so typing doesn't remount the inputs. */
function LineList({ title, lines, setLines }: { title: string; lines: Line[]; setLines: React.Dispatch<React.SetStateAction<Line[]>> }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-xs font-semibold text-text-muted">{title}</p>
      {lines.map((l, i) => (
        <div key={i} className="grid grid-cols-[1fr_110px_auto] gap-2">
          <Input aria-label={`${title} name`} value={l.label} placeholder="e.g. Bonus, Advance recovery" onChange={(e) => setLines((xs) => xs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          <Input aria-label={`${title} amount in rupees`} inputMode="decimal" value={l.amount} placeholder="₹" className="tabular-nums" onChange={(e) => setLines((xs) => xs.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
          <button type="button" className={iconButtonClass("danger")} aria-label={`Remove ${l.label || "line"}`} onClick={() => setLines((xs) => xs.filter((_, j) => j !== i))}>
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => setLines((xs) => [...xs, { label: "", amount: "" }])} className={buttonClass("ghost", "xs", "self-start")}>
        <Plus className="size-3.5" aria-hidden /> Add
      </button>
    </div>
  );
}

export function SlipEditor({
  slipId,
  employedDays,
  lopDays,
  lopSuggested,
  additions,
  deductions,
  notes,
  grossPaise,
}: {
  slipId: string;
  employedDays: number;
  lopDays: number;
  lopSuggested: number;
  additions: { label: string; paise: number }[];
  deductions: { label: string; paise: number }[];
  notes: string | null;
  grossPaise: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [lop, setLop] = useState(String(lopDays));
  const [adds, setAdds] = useState<Line[]>(additions.map((a) => ({ label: a.label, amount: paiseToRupeesInput(a.paise) })));
  const [deds, setDeds] = useState<Line[]>(deductions.map((d) => ({ label: d.label, amount: paiseToRupeesInput(d.paise) })));
  const [note, setNote] = useState(notes ?? "");
  const [msg, setMsg] = useState<Msg>(null);
  const [pending, start] = useTransition();

  const lopNum = Number(lop);
  const earned = Number.isFinite(lopNum) ? Math.round((grossPaise * Math.max(0, employedDays - lopNum)) / 30) : NaN;
  const sum = (ls: Line[]) => ls.reduce((s, l) => s + (Number.isNaN(toPaise(l.amount)) ? 0 : toPaise(l.amount)), 0);
  const net = earned + sum(adds) - sum(deds);

  const save = () => {
    const toLines = (ls: Line[]) => ls.filter((l) => l.label.trim() || l.amount.trim()).map((l) => ({ label: l.label.trim(), paise: toPaise(l.amount) }));
    const a = toLines(adds);
    const d = toLines(deds);
    if ([...a, ...d].some((l) => Number.isNaN(l.paise) || !l.label)) return setMsg({ tone: "error", text: "Give every line a name and an amount." });
    if (!Number.isFinite(lopNum) || lopNum < 0 || lopNum > employedDays || lopNum * 2 !== Math.floor(lopNum * 2)) {
      return setMsg({ tone: "error", text: `Unpaid days must be between 0 and ${employedDays} (half days allowed).` });
    }
    setMsg(null);
    start(async () => {
      const r = await updateSlip(slipId, { lopDays: lopNum, additions: a, deductions: d, notes: note });
      if (r.error) setMsg({ tone: "error", text: r.error });
      else {
        setOpen(false);
        router.refresh();
      }
    });
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("ghost", "xs")}>
        Adjust
      </button>
    );
  }
  return (
    <div className="mt-2 flex flex-col gap-3 rounded-[var(--radius-control)] border border-border bg-surface p-3 text-left">
      {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
      <Field label="Unpaid days (LOP)" htmlFor={`lop-${slipId}`} hint={`Suggested ${lopSuggested} from leave & attendance · out of ${employedDays}`}>
        <Input id={`lop-${slipId}`} inputMode="decimal" value={lop} onChange={(e) => setLop(e.target.value)} className="w-28 tabular-nums" />
      </Field>
      <LineList title="Additions" lines={adds} setLines={setAdds} />
      <LineList title="Deductions" lines={deds} setLines={setDeds} />
      <Field label="Note on the payslip" htmlFor={`note-${slipId}`}>
        <Textarea id={`note-${slipId}`} rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
      </Field>
      <p className="text-sm">
        Take-home: <span className="font-semibold tabular-nums">{Number.isNaN(net) ? "—" : formatINR(net)}</span>
      </p>
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={save} pending={pending}>
          Save
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
