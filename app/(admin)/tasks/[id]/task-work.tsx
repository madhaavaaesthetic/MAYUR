"use client";

import { useMemo, useState, useTransition } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { TASK_OUTCOMES, TASK_ROLES, type TaskStatus } from "@/config/tasks";
import { cn } from "@/lib/utils";
import { cancelTask, completeTask, reassignTask, startTask } from "../actions";

type BodyPart = { id: string; name: string; parentId: string | null };

export function TaskWork({
  taskId,
  kind,
  status,
  canWork,
  canManage,
  plannedSteps,
  plannedParams,
  bodyParts,
  staff,
}: {
  taskId: string;
  kind: string;
  status: TaskStatus;
  canWork: boolean;
  canManage: boolean;
  plannedSteps: string[];
  plannedParams: { label: string; value: string }[];
  bodyParts: BodyPart[];
  staff: { id: string; name: string; role: string }[];
}) {
  const [stepsDone, setStepsDone] = useState<Set<string>>(new Set());
  const [params, setParams] = useState(plannedParams.map((p) => ({ ...p })));
  const [parts, setParts] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState("");
  const [consumables, setConsumables] = useState("");
  const [outcome, setOutcome] = useState<string>(TASK_OUTCOMES[0]);
  const [complications, setComplications] = useState("");
  const [reassignTo, setReassignTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const groups = useMemo(
    () => bodyParts.filter((b) => !b.parentId).map((p) => ({ parent: p, children: bodyParts.filter((b) => b.parentId === p.id) })),
    [bodyParts],
  );
  const toggle = <T,>(set: Set<T>, v: T) => (set.has(v) ? (set.delete(v), new Set(set)) : new Set(set.add(v)));

  const procedureLink = kind === "procedure" && canWork && (status === "open" || status === "in_progress");
  return (
    <>
      {procedureLink && (
        <Card className="flex flex-wrap items-center gap-3 p-4">
          <p className="flex-1 text-sm text-text">Procedures are closed with the SOP treatment record: preparation &amp; infection control, equipment, parameters, products used, observations, aftercare and follow-up.</p>
          <a href={`/treatments/new?task=${taskId}`} className={buttonClass("primary", "sm")}>
            Record treatment
          </a>
        </Card>
      )}
      {canWork && !procedureLink && (
        <Card>
          <CardHeader eyebrow={status === "open" ? "Not started" : "In progress"} title="What you did" actions={
            status === "open" && (
              <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => setError((await startTask(taskId)).error ?? null))}>
                Start task
              </Button>
            )
          } />
          <div className="flex flex-col gap-4 p-5">
            {error && <FormMessage>{error}</FormMessage>}
            {plannedSteps.length > 0 && (
              <div>
                <p className="mb-1 text-sm font-semibold text-text">Steps done</p>
                {plannedSteps.map((s) => (
                  <label key={s} className="flex items-center gap-2 py-0.5 text-sm">
                    <input type="checkbox" checked={stepsDone.has(s)} onChange={() => setStepsDone((x) => toggle(x, s))} />
                    {s}
                  </label>
                ))}
              </div>
            )}
            {params.length > 0 && (
              <div>
                <p className="mb-1 text-sm font-semibold text-text">Settings actually used</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {params.map((p, i) => (
                    <Field key={i} label={p.label} htmlFor={`pv-${i}`}>
                      <Input id={`pv-${i}`} value={p.value} onChange={(e) => setParams((x) => x.map((y, j) => (j === i ? { ...y, value: e.target.value } : y)))} />
                    </Field>
                  ))}
                </div>
              </div>
            )}
            <div>
              <p className="mb-1 text-sm font-semibold text-text">Areas treated</p>
              <div className="flex flex-col gap-1.5">
                {groups.map(({ parent, children }) => (
                  <div key={parent.id} className="flex flex-wrap gap-1.5">
                    {[parent, ...children].map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        aria-pressed={parts.has(b.id)}
                        onClick={() => setParts((x) => toggle(x, b.id))}
                        className={cn("rounded-full border px-2.5 py-0.5 text-xs", parts.has(b.id) ? "border-primary bg-[#E3EEF9] text-peacock-deep" : "border-border bg-surface text-text-muted")}
                      >
                        {b.name}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Outcome" htmlFor="tw-out">
                <Select id="tw-out" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
                  {TASK_OUTCOMES.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Products / consumables used" htmlFor="tw-cons">
                <Input id="tw-cons" value={consumables} onChange={(e) => setConsumables(e.target.value)} placeholder="e.g. PRP kit ×1, numbing cream 5g" />
              </Field>
            </div>
            <Field label="Notes" htmlFor="tw-notes">
              <Textarea id="tw-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What was done, how the patient tolerated it…" />
            </Field>
            <Field label="Complications / reactions (if any)" htmlFor="tw-comp">
              <Input id="tw-comp" value={complications} onChange={(e) => setComplications(e.target.value)} />
            </Field>
            <Button
              type="button"
              className="self-end"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const res = await completeTask(taskId, {
                    notes,
                    stepsDone: [...stepsDone],
                    parameters: params.filter((p) => p.value.trim()),
                    consumables,
                    bodyPartIds: [...parts],
                    outcome,
                    complications,
                  });
                  if (res.error) setError(res.error);
                })
              }
            >
              {pending ? "Saving…" : "Submit report & close task"}
            </Button>
          </div>
        </Card>
      )}

      {canManage && (
        <Card className="flex flex-wrap items-center gap-3 p-4 text-sm">
          <Select aria-label="Reassign to" className="h-9 w-56" value={reassignTo} onChange={(e) => setReassignTo(e.target.value)}>
            <option value="">Reassign to…</option>
            <optgroup label="Role">
              {Object.entries(TASK_ROLES).map(([k, l]) => (
                <option key={k} value={`role:${k}`}>
                  {l}
                </option>
              ))}
            </optgroup>
            <optgroup label="Person">
              {staff.map((s) => (
                <option key={s.id} value={`staff:${s.id}`}>
                  {s.name}
                </option>
              ))}
            </optgroup>
          </Select>
          <button
            type="button"
            disabled={!reassignTo || pending}
            className={buttonClass("secondary", "sm")}
            onClick={() => {
              const [type, id] = reassignTo.split(":");
              start(async () => setError((await reassignTask(taskId, type === "staff" ? id! : null, type === "role" ? id! : null)).error ?? null));
            }}
          >
            Reassign
          </button>
          <button
            type="button"
            disabled={pending}
            className="ml-auto text-sm font-semibold text-destructive hover:underline"
            onClick={() => {
              const reason = window.prompt("Why cancel this task?");
              if (reason?.trim()) start(async () => setError((await cancelTask(taskId, reason)).error ?? null));
            }}
          >
            Cancel task
          </button>
          {!canWork && error && <span className="w-full text-destructive">{error}</span>}
        </Card>
      )}
    </>
  );
}
