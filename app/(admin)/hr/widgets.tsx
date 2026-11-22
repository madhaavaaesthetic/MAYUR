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

export function AttendanceCard({ branchId, state }: { branchId: string; state: { checkedIn: string | null; late: number; onBreak: boolean; checkedOut: string | null } }) {
  const [handover, setHandover] = useState("");
  const [batch, setBatch] = useState(1);
  const { error, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {!state.checkedIn ? (
        <>
          <p className="text-sm text-text-muted">Report 10 minutes before opening; 5 minutes&apos; grace (staff rules §1).</p>
          <Button type="button" disabled={pending} onClick={() => run(() => checkIn(branchId))}>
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
                <option value={1}>Lunch batch 1</option>
                <option value={2}>Lunch batch 2</option>
              </Select>
            )}
            <button type="button" disabled={pending} className={buttonClass("secondary", "sm")} onClick={() => run(() => toggleBreak(batch))}>
              {state.onBreak ? "Back from break" : "Start lunch break"}
            </button>
          </div>
          <Field label="Handover note" htmlFor="ho" hint="Pending patients, tasks, keys, cash — or 'Nothing pending' (staff rules §11).">
            <Textarea id="ho" rows={2} value={handover} onChange={(e) => setHandover(e.target.value)} maxLength={1000} />
          </Field>
          <Button type="button" variant="secondary" disabled={pending || !handover.trim()} onClick={() => run(() => checkOut(handover))}>
            Check out
          </Button>
        </>
      )}
    </div>
  );
}

export function LeaveForm() {
  const blank = { from: "", to: "", kind: "casual", reason: "" };
  const [v, setV] = useState(blank);
  const { error, ok, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-3">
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
      <Button type="button" size="sm" className="self-end" disabled={pending} onClick={() => run(() => requestLeave(v), "Sent to your manager.", () => setV(blank))}>
        Request leave
      </Button>
    </div>
  );
}

export function ShiftChangeForm({ staff }: { staff: Opt[] }) {
  const blank = { date: "", current: "", requested: "", swapWith: "", reason: "" };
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
      <Button type="button" size="sm" className="self-end" disabled={pending} onClick={() => run(() => requestShiftChange(v), "Sent for approval.", () => setV(blank))}>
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
      <button type="button" disabled={pending} className="text-xs font-semibold text-text-muted hover:underline" onClick={() => run(() => (type === "leave" ? decideLeave(id, "cancelled", "") : decideShiftChange(id, "cancelled")))}>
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
      <Button type="button" size="sm" className="self-end" disabled={pending || !v.staffId} onClick={() => run(() => recordTraining(v), "Training recorded.", () => setV(blank))}>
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
