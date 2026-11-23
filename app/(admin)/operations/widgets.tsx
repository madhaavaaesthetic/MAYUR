"use client";

import { useState, useTransition } from "react";
import { Check, Plus, Trash2 } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import {
  addEquipmentEvent,
  addSterilisationCycle,
  addWasteLog,
  recordEquipmentCheck,
  reportIssue,
  requestStock,
  resolveIssue,
  saveEmergencyContact,
  saveMachine,
  signOffChecklist,
  tickChecklist,
} from "./actions";

function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>, success?: string, after?: () => void) =>
    start(async () => {
      setError(null);
      setOk(null);
      const res = await fn();
      if (res.error) setError(res.error);
      else {
        if (success) setOk(success);
        after?.();
      }
    });
  return { error, ok, pending, run };
}

// ───────── Checklists ─────────

export type ChecklistItem = { templateId: string; label: string; responsible: string; done: boolean; doneBy: string | null; note: string | null };

export function ChecklistCard({ branchId, kind, title, items, signedOff, canSignOff }: { branchId: string; kind: string; title: string; items: ChecklistItem[]; signedOff: string | null; canSignOff: boolean }) {
  const { error, pending, run } = useAction();
  // Each tick shows at once and saves on its own, so staff can tick quickly; a failed save reverts that item.
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState<Record<string, boolean>>({});
  const [tickError, setTickError] = useState<string | null>(null);
  const isDone = (i: ChecklistItem) => local[i.templateId] ?? i.done;
  const doneCount = items.filter(isDone).length;
  const anySaving = Object.values(saving).some(Boolean);
  async function tick(i: ChecklistItem, done: boolean) {
    setTickError(null);
    setLocal((m) => ({ ...m, [i.templateId]: done }));
    setSaving((m) => ({ ...m, [i.templateId]: true }));
    const res = await tickChecklist(branchId, kind, i.templateId, done, "");
    setSaving((m) => ({ ...m, [i.templateId]: false }));
    if (res.error) {
      setLocal((m) => ({ ...m, [i.templateId]: !done }));
      setTickError(res.error);
    }
  }
  return (
    <div className="rounded-[var(--radius-card)] border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <p className="font-semibold text-text">
          {title} <span className="text-sm font-normal text-text-muted">· {doneCount}/{items.length}</span>
        </p>
        {signedOff ? (
          <span className="text-xs font-semibold text-status-completed">Signed off · {signedOff}</span>
        ) : (
          canSignOff &&
          (doneCount < items.length ? (
            <span className="text-xs text-text-muted">
              {items.length - doneCount} left to tick, then sign off
            </span>
          ) : (
            <Button type="button" size="sm" pending={pending} disabled={anySaving} onClick={() => run(() => signOffChecklist(branchId, kind))}>
              Sign off
            </Button>
          ))
        )}
      </div>
      {(error || tickError) && (
        <div className="px-4 pt-3">
          <FormMessage>{error ?? tickError}</FormMessage>
        </div>
      )}
      <ul className="divide-y divide-border">
        {items.map((i) => {
          const done = isDone(i);
          return (
            <li key={i.templateId}>
              <label className="flex cursor-pointer items-start gap-3 px-4 py-2.5 hover:bg-shell">
                <input type="checkbox" className="mt-1" checked={done} disabled={!!signedOff || saving[i.templateId]} onChange={(e) => tick(i, e.target.checked)} aria-label={i.label} />
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm", done ? "text-text-muted" : "text-text")}>{i.label}</span>
                  <span className="block text-xs text-text-muted">
                    {i.responsible}
                    {done && i.doneBy && local[i.templateId] === undefined ? ` · done by ${i.doneBy}` : ""}
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ───────── Equipment ─────────

const CHECK_ITEMS = [
  ["condition", "Machine condition checked"],
  ["electrical", "Electrical connections checked"],
  ["accessories", "Accessories available"],
  ["cleaned", "Equipment cleaned"],
  ["calibration", "Calibration / servicing status verified"],
  ["log_updated", "Machine log updated"],
] as const;

export function EquipmentCheckForm({ equipmentId, done }: { equipmentId: string; done: boolean }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Record<string, string>>({ malfunctions: "na" });
  const [note, setNote] = useState("");
  const { error, pending, run } = useAction();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass(done ? "ghost" : "primary", "sm")}>
        {done ? "Redo daily check" : "Daily check"}
      </button>
    );
  const anyNo = CHECK_ITEMS.some(([k]) => items[k] === "no");
  return (
    <div className="mt-2 w-full rounded-[var(--radius-control)] border border-border bg-shell p-3">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">Daily equipment checklist (SOP 6.1)</p>
      {error && <FormMessage>{error}</FormMessage>}
      <div className="flex flex-col gap-1.5">
        {[...CHECK_ITEMS, ["malfunctions", "Malfunctions reported"] as const].map(([k, label]) => (
          <div key={k} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{label}</span>
            <span className="flex gap-1">
              {(k === "malfunctions" ? ["yes", "no", "na"] : ["yes", "no"]).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setItems((x) => ({ ...x, [k]: v }))}
                  className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", items[k] === v ? (v === "no" && k !== "malfunctions" ? "bg-destructive text-white" : "bg-peacock text-white") : "bg-surface-sunken text-text-muted")}
                >
                  {v === "na" ? "N/A" : v === "yes" ? "Yes" : "No"}
                </button>
              ))}
            </span>
          </div>
        ))}
      </div>
      {anyNo && (
        <Field label="What failed?" htmlFor={`ck-note-${equipmentId}`} className="mt-2" required hint="The machine goes out of service and the Center Head is alerted.">
          <Input id={`ck-note-${equipmentId}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </Field>
      )}
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="mr-auto"
          onClick={() => setItems((x) => ({ ...Object.fromEntries(CHECK_ITEMS.map(([k]) => [k, "yes"])), malfunctions: x.malfunctions ?? "na" }))}
        >
          All OK
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button type="button" size="sm" pending={pending} onClick={() => run(() => recordEquipmentCheck(equipmentId, items as Parameters<typeof recordEquipmentCheck>[1], note), undefined, () => setOpen(false))}>
          {pending ? "Saving…" : "Save check"}
        </Button>
      </div>
    </div>
  );
}

export type MachineValues = { name: string; kind: string; serialNo: string; manufacturer: string; model: string; installedOn: string; serviceIntervalDays: string; calibrationIntervalDays: string; serviceVendor: string };
const EMPTY_MACHINE: MachineValues = { name: "", kind: "", serialNo: "", manufacturer: "", model: "", installedOn: "", serviceIntervalDays: "", calibrationIntervalDays: "", serviceVendor: "" };

export function MachineForm({ branchId, equipmentId = null, initial = EMPTY_MACHINE, label = "Add machine" }: { branchId: string; equipmentId?: string | null; initial?: MachineValues; label?: string }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(initial);
  const { error, pending, run } = useAction();
  const set = (patch: Partial<MachineValues>) => setV((x) => ({ ...x, ...patch }));
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "sm")}>
        {equipmentId ? "Edit details" : <><Plus className="size-3.5" aria-hidden /> {label}</>}
      </button>
    );
  const f = (key: keyof MachineValues, title: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <Field label={title} htmlFor={`m-${key}`}>
      <Input id={`m-${key}`} value={v[key]} onChange={(e) => set({ [key]: e.target.value } as Partial<MachineValues>)} {...props} />
    </Field>
  );
  return (
    <div className="w-full rounded-[var(--radius-control)] border border-border bg-shell p-4">
      {error && <FormMessage>{error}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-3">
        {f("name", "Name", { maxLength: 80 })}
        {f("kind", "Type (e.g. laser)", { maxLength: 40 })}
        {f("serialNo", "Serial no.", { maxLength: 80 })}
        {f("manufacturer", "Manufacturer", { maxLength: 80 })}
        {f("model", "Model", { maxLength: 80 })}
        {f("installedOn", "Installed on", { type: "date" })}
        {f("serviceIntervalDays", "Service every (days)", { inputMode: "numeric" })}
        {f("calibrationIntervalDays", "Calibrate every (days)", { inputMode: "numeric" })}
        {f("serviceVendor", "Service provider", { maxLength: 120 })}
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button type="button" size="sm" pending={pending} onClick={() => run(() => saveMachine(branchId, equipmentId, v), undefined, () => (setOpen(false), !equipmentId && setV(EMPTY_MACHINE)))}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}

export function EquipmentEventForm({ equipmentId, canApprove, outOfService = false }: { equipmentId: string; canApprove: boolean; outOfService?: boolean }) {
  const [v, setV] = useState({ kind: canApprove && outOfService ? "repair" : "service", detail: "", vendor: "", costRupees: "", on: "" });
  const { error, ok, pending, run } = useAction();
  const kinds = [
    ["service", "Preventive maintenance / service"],
    ["calibration", "Calibration"],
    ["malfunction", "Malfunction (takes it out of service)"],
    ...(canApprove ? ([["repair", "Repaired — back in service"], ["retired", "Retire machine"]] as const) : []),
    ["note", "Note"],
  ] as const;
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Entry" htmlFor="ev-kind">
          <Select id="ev-kind" value={v.kind} onChange={(e) => setV((x) => ({ ...x, kind: e.target.value }))}>
            {kinds.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Date" htmlFor="ev-on">
          <Input id="ev-on" type="date" value={v.on} onChange={(e) => setV((x) => ({ ...x, on: e.target.value }))} />
        </Field>
        <Field label="Service provider" htmlFor="ev-vendor">
          <Input id="ev-vendor" value={v.vendor} onChange={(e) => setV((x) => ({ ...x, vendor: e.target.value }))} maxLength={120} />
        </Field>
        <Field label="Cost (₹)" htmlFor="ev-cost">
          <Input id="ev-cost" inputMode="decimal" value={v.costRupees} onChange={(e) => setV((x) => ({ ...x, costRupees: e.target.value }))} />
        </Field>
      </div>
      <Field label="Details" htmlFor="ev-detail" required>
        <Textarea id="ev-detail" rows={3} value={v.detail} onChange={(e) => setV((x) => ({ ...x, detail: e.target.value }))} maxLength={1000} />
      </Field>
      <Button type="button" size="sm" className="self-end" pending={pending} onClick={() => run(() => addEquipmentEvent(equipmentId, v), "Saved to the equipment register.", () => setV((x) => ({ ...x, detail: "", costRupees: "" })))}>
        {pending ? "Saving…" : "Add to register"}
      </Button>
    </div>
  );
}

// ───────── Registers ─────────

export function SterilisationForm({ branchId }: { branchId: string }) {
  const blank = { cycleNo: "", method: "autoclave", load: "", expiresOn: "", indicatorOk: true, notes: "" };
  const [v, setV] = useState(blank);
  const { error, ok, pending, run } = useAction();
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Pack / cycle no." htmlFor="st-no" required>
          <Input id="st-no" value={v.cycleNo} onChange={(e) => setV((x) => ({ ...x, cycleNo: e.target.value }))} maxLength={40} />
        </Field>
        <Field label="Method" htmlFor="st-m">
          <Select id="st-m" value={v.method} onChange={(e) => setV((x) => ({ ...x, method: e.target.value }))}>
            <option value="autoclave">Autoclave</option>
            <option value="chemical">Chemical</option>
            <option value="dry_heat">Dry heat</option>
            <option value="uv">UV</option>
            <option value="other">Other</option>
          </Select>
        </Field>
        <Field label="Use before" htmlFor="st-exp" required>
          <Input id="st-exp" type="date" value={v.expiresOn} onChange={(e) => setV((x) => ({ ...x, expiresOn: e.target.value }))} />
        </Field>
      </div>
      <Field label="Load (instruments in the pack)" htmlFor="st-load" required>
        <Input id="st-load" value={v.load} onChange={(e) => setV((x) => ({ ...x, load: e.target.value }))} maxLength={300} />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={v.indicatorOk} onChange={(e) => setV((x) => ({ ...x, indicatorOk: e.target.checked }))} /> Indicator / strip passed
      </label>
      <Button type="button" size="sm" className="self-end" pending={pending} onClick={() => run(() => addSterilisationCycle(branchId, v), "Cycle recorded.", () => setV(blank))}>
        Record cycle
      </Button>
    </div>
  );
}

export function WasteForm({ branchId, today }: { branchId: string; today: string }) {
  const blank = { logDate: today, category: "yellow", quantityKg: "", bags: "", handedTo: "", manifestNo: "", notes: "" };
  const [v, setV] = useState(blank);
  const { error, ok, pending, run } = useAction();
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Date" htmlFor="bw-d">
          <Input id="bw-d" type="date" value={v.logDate} onChange={(e) => setV((x) => ({ ...x, logDate: e.target.value }))} />
        </Field>
        <Field label="Colour category" htmlFor="bw-c" hint="Yellow: anatomical/soiled · Red: contaminated plastics · White: sharps · Blue: glass">
          <Select id="bw-c" value={v.category} onChange={(e) => setV((x) => ({ ...x, category: e.target.value }))}>
            <option value="yellow">Yellow</option>
            <option value="red">Red</option>
            <option value="white">White (sharps)</option>
            <option value="blue">Blue (glass)</option>
            <option value="general">General (non-biomedical)</option>
          </Select>
        </Field>
        <Field label="Weight (kg)" htmlFor="bw-q" required>
          <Input id="bw-q" inputMode="decimal" value={v.quantityKg} onChange={(e) => setV((x) => ({ ...x, quantityKg: e.target.value }))} />
        </Field>
        <Field label="Bags" htmlFor="bw-b">
          <Input id="bw-b" inputMode="numeric" value={v.bags} onChange={(e) => setV((x) => ({ ...x, bags: e.target.value }))} />
        </Field>
        <Field label="Handed to (authorised agency)" htmlFor="bw-h">
          <Input id="bw-h" value={v.handedTo} onChange={(e) => setV((x) => ({ ...x, handedTo: e.target.value }))} maxLength={120} />
        </Field>
        <Field label="Manifest no." htmlFor="bw-m">
          <Input id="bw-m" value={v.manifestNo} onChange={(e) => setV((x) => ({ ...x, manifestNo: e.target.value }))} maxLength={60} />
        </Field>
      </div>
      <Button type="button" size="sm" className="self-end" pending={pending} onClick={() => run(() => addWasteLog(branchId, v), "Entry recorded.", () => setV(blank))}>
        Record waste
      </Button>
    </div>
  );
}

// ───────── Issues & requests ─────────

export function IssueForm({ branchId, machines }: { branchId: string; machines: { id: string; name: string }[] }) {
  const blank = { kind: "malfunction", description: "", equipmentId: "" };
  const [v, setV] = useState(blank);
  const { error, ok, pending, run } = useAction();
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="What kind?" htmlFor="is-k">
          <Select id="is-k" value={v.kind} onChange={(e) => setV((x) => ({ ...x, kind: e.target.value }))}>
            <option value="malfunction">Equipment malfunction</option>
            <option value="damage">Damage</option>
            <option value="shortage">Shortage</option>
            <option value="operational">Operational issue / concern</option>
            <option value="suggestion">Suggestion</option>
            <option value="other">Other</option>
          </Select>
        </Field>
        {(v.kind === "malfunction" || v.kind === "damage") && (
          <Field label="Machine" htmlFor="is-e" hint={v.kind === "malfunction" ? "It goes out of service until the Center Head marks it repaired." : undefined}>
            <Select id="is-e" value={v.equipmentId} onChange={(e) => setV((x) => ({ ...x, equipmentId: e.target.value }))}>
              <option value="">—</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      <Field label="Details" htmlFor="is-d" required>
        <Textarea id="is-d" rows={3} value={v.description} onChange={(e) => setV((x) => ({ ...x, description: e.target.value }))} maxLength={1000} />
      </Field>
      <Button type="button" size="sm" className="self-end" pending={pending} onClick={() => run(() => reportIssue(branchId, v), "Sent to the Center Head.", () => setV(blank))}>
        Send report
      </Button>
    </div>
  );
}

export function IssueActions({ issueId, status }: { issueId: string; status: string }) {
  const [text, setText] = useState("");
  const { error, pending, run } = useAction();
  if (status === "resolved") return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {status === "open" && (
        <button type="button" disabled={pending} className={buttonClass("ghost", "sm")} onClick={() => run(() => resolveIssue(issueId, "acknowledged", ""))}>
          Acknowledge
        </button>
      )}
      <Input aria-label="How it was resolved" className="h-8 w-64" placeholder="How it was resolved" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
      <button type="button" disabled={pending || !text.trim()} className={buttonClass("secondary", "sm")} onClick={() => run(() => resolveIssue(issueId, "resolved", text))}>
        <Check className="size-3.5" aria-hidden /> Resolve
      </button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}

export function StockRequestForm({ branchId }: { branchId: string }) {
  const [rows, setRows] = useState([{ name: "", qty: "", note: "" }]);
  const [notes, setNotes] = useState("");
  const { error, ok, pending, run } = useAction();
  return (
    <div className="flex flex-col gap-2">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[2fr_1fr_2fr_auto] gap-2">
          <Input aria-label="Item" placeholder="Item" value={r.name} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} />
          <Input aria-label="Quantity" placeholder="Qty" value={r.qty} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, qty: e.target.value } : y)))} />
          <Input aria-label="Note" placeholder="Note" value={r.note} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, note: e.target.value } : y)))} />
          <button type="button" onClick={() => setRows((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : x))} className="px-2 text-text-muted hover:text-destructive" aria-label="Remove item">
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => setRows((x) => [...x, { name: "", qty: "", note: "" }])} className={buttonClass("secondary", "sm", "self-start")}>
        <Plus className="size-4" aria-hidden /> Add item
      </button>
      <Input aria-label="Why it's needed" placeholder="Why it's needed (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} />
      <Button type="button" size="sm" className="self-end" pending={pending} onClick={() => run(() => requestStock(branchId, rows, notes), "Sent to the inventory in-charge.", () => (setRows([{ name: "", qty: "", note: "" }]), setNotes("")))}>
        Send request
      </Button>
    </div>
  );
}

export function EmergencyContactForm({ branchId, initial }: { branchId: string; initial?: { id: string; kind: string; label: string; phone: string } }) {
  const blank = { id: null as string | null, kind: "ambulance", label: "", phone: "" };
  const [open, setOpen] = useState(!initial);
  const [v, setV] = useState(initial ?? blank);
  const { error, pending, run } = useAction();
  if (!open)
    return (
      <button type="button" className={buttonClass("secondary", "xs")} onClick={() => setOpen(true)}>
        Edit
      </button>
    );
  return (
    <div className={cn("flex flex-wrap items-end gap-2", initial && "w-full pt-2")}>
      <Select aria-label="Type" className="h-9 w-36" value={v.kind} onChange={(e) => setV((x) => ({ ...x, kind: e.target.value }))}>
        <option value="ambulance">Ambulance</option>
        <option value="hospital">Hospital</option>
        <option value="doctor">Doctor on call</option>
        <option value="fire">Fire</option>
        <option value="police">Police</option>
        <option value="other">Other</option>
      </Select>
      <Input aria-label="Name" placeholder="Name" className="h-9 w-48" value={v.label} onChange={(e) => setV((x) => ({ ...x, label: e.target.value }))} />
      <Input aria-label="Number" placeholder="Number" inputMode="tel" className="h-9 w-40" value={v.phone} onChange={(e) => setV((x) => ({ ...x, phone: e.target.value }))} />
      <Button type="button" size="sm" pending={pending} onClick={() => run(() => saveEmergencyContact(branchId, v), undefined, () => (initial ? setOpen(false) : setV(blank)))}>
        {pending ? "Saving…" : initial ? "Save" : "Add contact"}
      </Button>
      {initial && (
        <button type="button" className={buttonClass("ghost", "sm")} onClick={() => (setV(initial), setOpen(false))}>
          Cancel
        </button>
      )}
      {error && (
        <span role="alert" className="w-full text-xs text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
