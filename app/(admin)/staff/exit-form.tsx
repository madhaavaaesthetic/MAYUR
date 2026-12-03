"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { UserMinus, UserCheck } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { offboardStaff, reinstateStaff } from "./actions";
import { EXIT_KINDS, type ExitKindKey, type ExitState } from "./schema";

const todayIst = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

function Result({ done, what }: { done: NonNullable<ExitState["done"]>; what: string }) {
  const router = useRouter();
  return (
    <div className="flex flex-col gap-3">
      <FormMessage tone={done.emailed ? "success" : "error"}>
        {done.emailed
          ? `${what}. The signed letter was emailed to ${done.to}.`
          : `${what}, but the letter couldn't be emailed${done.emailError ? ` (${done.emailError})` : ""}. Share it with them another way.`}
      </FormMessage>
      {done.tasks > 0 && <p className="text-sm text-text-muted">{done.tasks} open task(s) went back to their team.</p>}
      <Button type="button" variant="secondary" className="self-start" onClick={() => router.refresh()}>
        Done
      </Button>
    </div>
  );
}

/** Remove (resigned / left / terminated) or suspend a staff member, with a signed letter emailed to them. */
export function ExitForm({ staffId, name, email, signer, allowSuspend }: { staffId: string; name: string; email: string | null; signer: string; allowSuspend: boolean }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ kind: (allowSuspend ? "resigned" : "terminated") as ExitKindKey, effectiveOn: todayIst(), reason: "", remarks: "", signature: "", confirm: false });
  const [state, setState] = useState<ExitState>({});
  const [pending, start] = useTransition();

  if (state.done) return <Result done={state.done} what={`${EXIT_KINDS[v.kind].verb}: ${name}`} />;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "sm")}>
        <UserMinus className="size-4" aria-hidden /> Remove or suspend
      </button>
    );

  const kinds = (Object.keys(EXIT_KINDS) as ExitKindKey[]).filter((k) => allowSuspend || k !== "suspended");
  return (
    <div className="flex flex-col gap-4">
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="What happened" htmlFor="ex-kind" required>
          <Select id="ex-kind" value={v.kind} onChange={(e) => setV((x) => ({ ...x, kind: e.target.value as ExitKindKey }))}>
            {kinds.map((k) => (
              <option key={k} value={k}>
                {EXIT_KINDS[k].label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={v.kind === "suspended" ? "Suspended from" : v.kind === "resigned" ? "Last working day" : "Effective date"} htmlFor="ex-date" required>
          <Input id="ex-date" type="date" value={v.effectiveOn} onChange={(e) => setV((x) => ({ ...x, effectiveOn: e.target.value }))} />
        </Field>
      </div>
      <Field label="Reason" htmlFor="ex-reason" required hint="Short, e.g. “Personal reasons”, “Repeated absence”, “Patient complaint under review”.">
        <Input id="ex-reason" value={v.reason} maxLength={500} onChange={(e) => setV((x) => ({ ...x, reason: e.target.value }))} />
      </Field>
      <Field label="Your remarks (go in the letter)" htmlFor="ex-remarks" required>
        <Textarea id="ex-remarks" rows={4} value={v.remarks} maxLength={4000} onChange={(e) => setV((x) => ({ ...x, remarks: e.target.value }))} />
      </Field>
      <div className="rounded-[var(--radius-control)] bg-surface-sunken p-4 text-sm">
        <p className="font-semibold text-text">What happens when you confirm</p>
        <ul className="mt-1 list-disc pl-5 text-text-muted">
          <li>{name}&apos;s login is switched off at once.</li>
          <li>Their open tasks go back to their team.</li>
          <li>Super admins and the Center Head are told.</li>
          <li>
            A letter signed by you, with your remarks, the return-of-property and settlement steps, is emailed to{" "}
            <span className="font-semibold text-text">{email ?? "— no email on this profile"}</span>.
          </li>
        </ul>
      </div>
      <Field label={`Sign: type your full name (${signer})`} htmlFor="ex-sign" required>
        <Input id="ex-sign" value={v.signature} autoComplete="off" onChange={(e) => setV((x) => ({ ...x, signature: e.target.value }))} className="font-display text-lg" />
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={v.confirm} onChange={(e) => setV((x) => ({ ...x, confirm: e.target.checked }))} />
        <span>I confirm this decision and sign the letter.</span>
      </label>
      <div className="flex gap-2">
        <Button
          type="button"
          variant="destructive"
          disabled={pending || !v.confirm}
          onClick={() => start(async () => setState(await offboardStaff(staffId, { ...v, confirm: v.confirm as true })))}
        >
          {pending ? "Saving…" : `${EXIT_KINDS[v.kind].verb} and email the letter`}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

/** Lift a suspension (or, for super admins, bring back someone who left). */
export function ReinstateForm({ staffId, name, signer }: { staffId: string; name: string; signer: string }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ effectiveOn: todayIst(), remarks: "", signature: "" });
  const [state, setState] = useState<ExitState>({});
  const [pending, start] = useTransition();

  if (state.done) return <Result done={state.done} what={`${name} is reinstated`} />;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "sm")}>
        <UserCheck className="size-4" aria-hidden /> Reinstate
      </button>
    );
  return (
    <div className="flex flex-col gap-4">
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <Field label="Resumes on" htmlFor="re-date" required>
        <Input id="re-date" type="date" value={v.effectiveOn} onChange={(e) => setV((x) => ({ ...x, effectiveOn: e.target.value }))} />
      </Field>
      <Field label="Your remarks (go in the letter)" htmlFor="re-remarks" required>
        <Textarea id="re-remarks" rows={3} value={v.remarks} maxLength={4000} onChange={(e) => setV((x) => ({ ...x, remarks: e.target.value }))} />
      </Field>
      <Field label={`Sign: type your full name (${signer})`} htmlFor="re-sign" required>
        <Input id="re-sign" value={v.signature} autoComplete="off" onChange={(e) => setV((x) => ({ ...x, signature: e.target.value }))} className="font-display text-lg" />
      </Field>
      <div className="flex gap-2">
        <Button type="button" disabled={pending} onClick={() => start(async () => setState(await reinstateStaff(staffId, v)))}>
          {pending ? "Saving…" : "Reinstate and email the letter"}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
