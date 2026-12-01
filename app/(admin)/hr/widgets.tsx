"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import {
  addConductNote,
  checkIn,
  checkOut,
  decideLeave,
  decideShiftChange,
  recordTraining,
  requestLeave,
  requestShiftChange,
  setReportingManager,
  setStaffSchedule,
  startStaffChecklist,
  tickStaffChecklist,
  toggleBreak,
} from "./actions";

function useRun() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>, success?: string, after?: () => void) =>
    start(async () => {
      setError(null);
      setOk(null);
      const res = await fn();
      if (res.error) return setError(res.error);
      if (success) setOk(success);
      after?.();
      router.refresh();
    });
  return { error, ok, pending, run };
}
type Opt = { id: string; name: string };

export function AttendanceCard({
  branchId,
  state,
  shift,
  lunchBatch,
}: {
  branchId: string;
  state: { checkedIn: string | null; late: number; onBreak: boolean; checkedOut: string | null };
  /** "11:00–19:00", or null when no personal shift is set (branch opening time applies). */
  shift: string | null;
  lunchBatch: number | null;
}) {
  const [handover, setHandover] = useState("");
  const [batch, setBatch] = useState(lunchBatch ?? 1);
  const { error, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {!state.checkedIn ? (
        <>
          <p className="text-sm text-text-muted">
            {shift ? `Your shift: ${shift}. ` : ""}Report 10 minutes before {shift ? "your shift starts" : "opening"}; 5 minutes&apos; grace (staff rules §1).
            {lunchBatch ? ` Lunch: batch ${lunchBatch}.` : ""}
          </p>
          <Button type="button" pending={pending} onClick={() => run(() => checkIn(branchId))}>
            Check in
          </Button>
        </>
      ) : state.checkedOut ? (
        <p className="text-sm">
          Checked in {state.checkedIn} · checked out {state.checkedOut}.
        </p>
      ) : (
        <>
          <p className="text-sm">
            Checked in at <strong>{state.checkedIn}</strong>
            {state.late > 0 ? <span className="text-destructive"> · {state.late} min late</span> : " · on time"}
            {state.onBreak ? " · on lunch break" : ""}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {!state.onBreak && (
              <Select aria-label="Lunch batch" className="h-9 w-36" value={batch} onChange={(e) => setBatch(Number(e.target.value))}>
                <option value={1}>Lunch batch 1{lunchBatch === 1 ? " (yours)" : ""}</option>
                <option value={2}>Lunch batch 2{lunchBatch === 2 ? " (yours)" : ""}</option>
              </Select>
            )}
            <button type="button" disabled={pending} className={buttonClass("secondary", "sm")} onClick={() => run(() => toggleBreak(batch))}>
              {state.onBreak ? "Back from break" : "Start lunch break"}
            </button>
          </div>
          <Field label="Handover note" htmlFor="ho" hint="Pending patients, tasks, keys, cash — or 'Nothing pending' (staff rules §11).">
            <Textarea id="ho" rows={2} value={handover} onChange={(e) => setHandover(e.target.value)} maxLength={1000} />
          </Field>
          <Button type="button" variant="secondary" pending={pending} disabled={!handover.trim()} onClick={() => run(() => checkOut(handover))}>
            Check out
          </Button>
        </>
      )}
    </div>
  );
}

export type LeaveBalance = { entitled: number; taken: number; pending: number; remaining: number; yearStart: string; yearEnd: string };

export function LeaveForm({ balance }: { balance: LeaveBalance | null }) {
  const blank = { from: "", to: "", kind: "casual", reason: "" };
  const [v, setV] = useState(blank);
  const { error, ok, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-3">
      {balance && (
        <p className="rounded-[var(--radius-control)] bg-surface-sunken px-3 py-2 text-sm">
          <strong className="tabular-nums">{Math.max(balance.remaining - balance.pending, 0)}</strong> of {balance.entitled} leave days left
          <span className="text-text-muted">
            {" "}
            · {balance.taken} taken{balance.pending ? ` · ${balance.pending} waiting for approval` : ""} · leave year {balance.yearStart} – {balance.yearEnd}
          </span>
        </p>
      )}
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="From" htmlFor="lv-f">
          <Input id="lv-f" type="date" value={v.from} onChange={(e) => setV((x) => ({ ...x, from: e.target.value, to: x.to || e.target.value }))} />
        </Field>
        <Field label="To" htmlFor="lv-t">
          <Input id="lv-t" type="date" value={v.to} onChange={(e) => setV((x) => ({ ...x, to: e.target.value }))} />
        </Field>
        <Field label="Type" htmlFor="lv-k">
          <Select id="lv-k" value={v.kind} onChange={(e) => setV((x) => ({ ...x, kind: e.target.value }))}>
            <option value="casual">Casual</option>
            <option value="earned">Earned</option>
            <option value="sick">Sick</option>
            <option value="emergency">Emergency</option>
            <option value="unpaid">Unpaid</option>
            <option value="other">Other</option>
          </Select>
        </Field>
      </div>
      <Field label="Reason" htmlFor="lv-r" required hint="Friday–Sunday leave is only for genuine emergencies; planned leave needs advance notice.">
        <Input id="lv-r" value={v.reason} onChange={(e) => setV((x) => ({ ...x, reason: e.target.value }))} maxLength={500} />
      </Field>
      <Button type="button" size="sm" className="self-end" pending={pending} onClick={() => run(() => requestLeave(v), "Sent to your manager.", () => setV(blank))}>
        Request leave
      </Button>
    </div>
  );
}

export function ShiftChangeForm({ staff, currentShift }: { staff: Opt[]; currentShift?: string | null }) {
  const blank = { date: "", current: currentShift ?? "", requested: "", swapWith: "", reason: "" };
  const [v, setV] = useState(blank);
  const { error, ok, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date" htmlFor="sc-d">
          <Input id="sc-d" type="date" value={v.date} onChange={(e) => setV((x) => ({ ...x, date: e.target.value }))} />
        </Field>
        <Field label="Swap with (optional)" htmlFor="sc-w">
          <Select id="sc-w" value={v.swapWith} onChange={(e) => setV((x) => ({ ...x, swapWith: e.target.value }))}>
            <option value="">—</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Current shift" htmlFor="sc-c">
          <Input id="sc-c" placeholder="e.g. 10:00–19:00" value={v.current} onChange={(e) => setV((x) => ({ ...x, current: e.target.value }))} />
        </Field>
        <Field label="Requested shift" htmlFor="sc-r">
          <Input id="sc-r" placeholder="e.g. 12:00–21:00" value={v.requested} onChange={(e) => setV((x) => ({ ...x, requested: e.target.value }))} />
        </Field>
      </div>
      <Field label="Reason" htmlFor="sc-re" required>
        <Input id="sc-re" value={v.reason} onChange={(e) => setV((x) => ({ ...x, reason: e.target.value }))} maxLength={300} />
      </Field>
      <Button type="button" size="sm" className="self-end" pending={pending} onClick={() => run(() => requestShiftChange(v), "Sent for approval.", () => setV(blank))}>
        Request shift change
      </Button>
    </div>
  );
}

export function DecisionButtons({ id, type, own }: { id: string; type: "leave" | "shift"; own: boolean }) {
  const [note, setNote] = useState("");
  const { error, pending, run } = useRun();
  if (own)
    return (
      <button type="button" disabled={pending} className={buttonClass("ghost", "xs")} onClick={() => run(() => (type === "leave" ? decideLeave(id, "cancelled", "") : decideShiftChange(id, "cancelled")))}>
        Cancel request
      </button>
    );
  return (
    <span className="flex flex-wrap items-center gap-2">
      {type === "leave" && <Input aria-label="Note (needed to reject)" className="h-8 w-44" placeholder="Note (needed to reject)" value={note} onChange={(e) => setNote(e.target.value)} />}
      <button type="button" disabled={pending} className={buttonClass("secondary", "sm")} onClick={() => run(() => (type === "leave" ? decideLeave(id, "approved", note) : decideShiftChange(id, "approved")))}>
        Approve
      </button>
      <button type="button" disabled={pending} className={buttonClass("ghost", "sm")} onClick={() => run(() => (type === "leave" ? decideLeave(id, "rejected", note) : decideShiftChange(id, "rejected")))}>
        Reject
      </button>
      {error && <span className="w-full text-xs text-destructive">{error}</span>}
    </span>
  );
}

export function TrainingForm({ staff }: { staff: Opt[] }) {
  const blank = { staffId: "", kind: "induction", title: "", equipmentKind: "", trainer: "", trainedOn: "", validUntil: "", competency: "competent", notes: "" };
  const [v, setV] = useState(blank);
  const { error, ok, pending, run } = useRun();
  const set = (p: Partial<typeof blank>) => setV((x) => ({ ...x, ...p }));
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Employee" htmlFor="tr-s">
          <Select id="tr-s" value={v.staffId} onChange={(e) => set({ staffId: e.target.value })}>
            <option value="">Choose…</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Training" htmlFor="tr-k">
          <Select id="tr-k" value={v.kind} onChange={(e) => set({ kind: e.target.value })}>
            <option value="induction">Induction</option>
            <option value="sop">SOP training</option>
            <option value="clinical">Clinical</option>
            <option value="equipment">Equipment (authorises operating a machine type)</option>
            <option value="hygiene">Hygiene</option>
            <option value="customer_service">Customer service</option>
            <option value="other">Other</option>
          </Select>
        </Field>
        {v.kind === "equipment" && (
          <Field label="Machine type" htmlFor="tr-e" required hint="Must match the machine's type, e.g. laser.">
            <Input id="tr-e" value={v.equipmentKind} onChange={(e) => set({ equipmentKind: e.target.value })} />
          </Field>
        )}
        <Field label="Title" htmlFor="tr-t" required>
          <Input id="tr-t" value={v.title} onChange={(e) => set({ title: e.target.value })} maxLength={160} />
        </Field>
        <Field label="Trainer" htmlFor="tr-by" required>
          <Input id="tr-by" value={v.trainer} onChange={(e) => set({ trainer: e.target.value })} maxLength={120} />
        </Field>
        <Field label="Date" htmlFor="tr-d" required>
          <Input id="tr-d" type="date" value={v.trainedOn} onChange={(e) => set({ trainedOn: e.target.value })} />
        </Field>
        <Field label="Valid until" htmlFor="tr-v">
          <Input id="tr-v" type="date" value={v.validUntil} onChange={(e) => set({ validUntil: e.target.value })} />
        </Field>
        <Field label="Competency" htmlFor="tr-c">
          <Select id="tr-c" value={v.competency} onChange={(e) => set({ competency: e.target.value })}>
            <option value="competent">Competent</option>
            <option value="needs_support">Needs support</option>
          </Select>
        </Field>
      </div>
      <Button type="button" size="sm" className="self-end" pending={pending} disabled={!v.staffId} onClick={() => run(() => recordTraining(v), "Training recorded.", () => setV(blank))}>
        Record training
      </Button>
    </div>
  );
}

export function ManagerSelect({ staffId, value, staff }: { staffId: string; value: string; staff: Opt[] }) {
  const { error, pending, run } = useRun();
  return (
    <span className="flex flex-col">
      <Select aria-label="Reporting manager" className="h-8 w-48" defaultValue={value} disabled={pending} onChange={(e) => run(() => setReportingManager(staffId, e.target.value))}>
        <option value="">No manager</option>
        {staff
          .filter((s) => s.id !== staffId)
          .map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
      </Select>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}

export function StaffChecklistControls({ staffId, checklists }: { staffId: string; checklists: { id: string; kind: string; items: { label: string; done: boolean }[]; completedAt: string | null }[] }) {
  const { error, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-2">
      {error && <p className="text-xs text-destructive">{error}</p>}
      {(["joining", "exit"] as const).map((k) => {
        const c = checklists.find((x) => x.kind === k);
        if (!c)
          return (
            <button key={k} type="button" disabled={pending} className={buttonClass("ghost", "sm", "self-start")} onClick={() => run(() => startStaffChecklist(staffId, k))}>
              Start {k} checklist
            </button>
          );
        return (
          <details key={k} className="rounded-[var(--radius-control)] bg-shell p-2 text-sm">
            <summary className="cursor-pointer font-semibold capitalize">
              {k} checklist · {c.items.filter((i) => i.done).length}/{c.items.length}
              {c.completedAt ? " · complete" : ""}
            </summary>
            <ul className="mt-2 flex flex-col gap-1">
              {c.items.map((it, i) => (
                <li key={i}>
                  <label className="flex items-start gap-2">
                    <input type="checkbox" className="mt-1" checked={it.done} disabled={pending} onChange={(e) => run(() => tickStaffChecklist(c.id, i, e.target.checked))} />
                    <span>{it.label}</span>
                  </label>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </div>
  );
}

export function ConductNoteForm({ staff }: { staff: Opt[] }) {
  const blank = { staffId: "", kind: "late", note: "" };
  const [v, setV] = useState(blank);
  const { error, ok, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-2">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_2fr_auto]">
        <Select aria-label="Employee" className="h-9" value={v.staffId} onChange={(e) => setV((x) => ({ ...x, staffId: e.target.value }))}>
          <option value="">Employee…</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Select aria-label="Kind" className="h-9" value={v.kind} onChange={(e) => setV((x) => ({ ...x, kind: e.target.value }))}>
          <option value="late">Late arrival</option>
          <option value="absence">Absence without notice</option>
          <option value="conduct">Conduct</option>
          <option value="grooming">Grooming / uniform</option>
          <option value="phone_use">Personal phone use</option>
          <option value="appreciation">Appreciation</option>
          <option value="other">Other</option>
        </Select>
        <Input aria-label="Note" className="h-9" placeholder="Note" value={v.note} onChange={(e) => setV((x) => ({ ...x, note: e.target.value }))} maxLength={500} />
        <button type="button" disabled={pending || !v.staffId} className={buttonClass("secondary", "sm")} onClick={() => run(() => addConductNote(v.staffId, v.kind, v.note), "Recorded.", () => setV(blank))}>
          Add
        </button>
      </div>
    </div>
  );
}

/** Usual shift and lunch batch for one person (HR / Center Head). */
export function ScheduleEditor({ staffId, start, end, lunchBatch, canEdit }: { staffId: string; start: string; end: string; lunchBatch: number | null; canEdit: boolean }) {
  const [v, setV] = useState({ start, end, lunchBatch: lunchBatch ? String(lunchBatch) : "" });
  const { error, ok, pending, run } = useRun();
  if (!canEdit)
    return (
      <span className="text-xs text-text-muted">
        {start && end ? `Shift ${start}–${end}` : "No shift set"}
        {lunchBatch ? ` · lunch batch ${lunchBatch}` : ""}
      </span>
    );
  const dirty = v.start !== start || v.end !== end || v.lunchBatch !== (lunchBatch ? String(lunchBatch) : "");
  return (
    <span className="flex flex-col gap-1">
      <span className="flex flex-wrap items-center gap-1.5">
        <Input aria-label="Shift starts" type="time" className="h-8 w-[6.5rem]" value={v.start} onChange={(e) => setV((x) => ({ ...x, start: e.target.value }))} />
        <span className="text-text-muted">–</span>
        <Input aria-label="Shift ends" type="time" className="h-8 w-[6.5rem]" value={v.end} onChange={(e) => setV((x) => ({ ...x, end: e.target.value }))} />
        <Select aria-label="Lunch batch" className="h-8 w-28" value={v.lunchBatch} onChange={(e) => setV((x) => ({ ...x, lunchBatch: e.target.value }))}>
          <option value="">Lunch —</option>
          <option value="1">Batch 1</option>
          <option value="2">Batch 2</option>
        </Select>
        {dirty && (
          <button type="button" disabled={pending} className={buttonClass("secondary", "xs")} onClick={() => run(() => setStaffSchedule(staffId, v), "Saved")}>
            Save
          </button>
        )}
      </span>
      {error && <span className="text-xs text-destructive">{error}</span>}
      {ok && !dirty && <span className="text-xs text-status-completed">{ok}</span>}
    </span>
  );
}
