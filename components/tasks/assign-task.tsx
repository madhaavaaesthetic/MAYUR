"use client";

import { useState, useTransition } from "react";
import { useSubmitKey } from "@/components/use-submit-key";
import { useRouter } from "next/navigation";
import { ClipboardPlus } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { TASK_KINDS, TASK_ROLES, type TaskKind } from "@/config/tasks";
import { createTask } from "@/app/(admin)/tasks/actions";

export type StaffOption = { id: string; name: string; role: string };

/** "label: value" lines → parameters. */
function parseParams(text: string) {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf(":");
      return i > 0 ? { label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() } : { label: l, value: "" };
    })
    .filter((p) => p.label);
}

export function AssignTask({
  branchId,
  patientId,
  staff,
  appointmentId = null,
  consultationId = null,
  prescriptionId = null,
  packageSessionId = null,
  defaultKind = "procedure",
  defaultTitle = "",
  defaultInstructions = "",
  buttonLabel = "Assign task",
  startOpen = false,
}: {
  branchId: string;
  patientId: string | null;
  staff: StaffOption[];
  appointmentId?: string | null;
  consultationId?: string | null;
  prescriptionId?: string | null;
  packageSessionId?: string | null;
  defaultKind?: TaskKind;
  defaultTitle?: string;
  defaultInstructions?: string;
  buttonLabel?: string;
  startOpen?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(startOpen);
  const [kind, setKind] = useState<TaskKind>(defaultKind);
  const [title, setTitle] = useState(defaultTitle);
  const [who, setWho] = useState<string>(`role:${TASK_KINDS[defaultKind].defaultRole}`);
  const [priority, setPriority] = useState<"normal" | "urgent">("normal");
  const [due, setDue] = useState("");
  const [instructions, setInstructions] = useState(defaultInstructions);
  const [steps, setSteps] = useState("");
  const [params, setParams] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const submitKey = useSubmitKey();

  if (!open) {
    return (
      <span className="inline-flex flex-col items-start gap-1">
        <button type="button" onClick={() => (setOpen(true), setDone(null))} className={buttonClass("secondary", "sm")}>
          <ClipboardPlus className="size-3.5" aria-hidden /> {buttonLabel}
        </button>
        {done && <span className="text-xs text-status-completed">{done}</span>}
      </span>
    );
  }

  function submit() {
    setError(null);
    const [type, id] = who.split(":");
    start(async () => {
      const res = await createTask({
        branchId,
        patientId,
        kind,
        title: title.trim() || TASK_KINDS[kind].label,
        instructions,
        steps: steps.split("\n").map((s) => s.trim()).filter(Boolean),
        parameters: parseParams(params),
        priority,
        dueAt: due ? new Date(due).toISOString() : null,
        assignedStaffId: type === "staff" ? id! : null,
        assignedRole: type === "role" ? id! : null,
        appointmentId,
        consultationId,
        prescriptionId,
        packageSessionId,
        submitKey: submitKey.get(),
      });
      if (res.error) return setError(res.error);
      submitKey.renew();
      setOpen(false);
      setDone("Task sent. They've been notified.");
      router.refresh();
    });
  }

  return (
    <div className="flex w-full flex-col gap-3 rounded-[var(--radius-control)] border border-border bg-shell p-4">
      {error && <FormMessage>{error}</FormMessage>}
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Type" htmlFor="tk-kind" hint={TASK_KINDS[kind].hint}>
          <Select
            id="tk-kind"
            value={kind}
            onChange={(e) => {
              const k = e.target.value as TaskKind;
              setKind(k);
              setWho(`role:${TASK_KINDS[k].defaultRole}`);
            }}
          >
            {(Object.keys(TASK_KINDS) as TaskKind[]).map((k) => (
              <option key={k} value={k}>
                {TASK_KINDS[k].label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Send to" htmlFor="tk-who" hint="A role notifies everyone in it at this branch; the first to start takes it.">
          <Select id="tk-who" value={who} onChange={(e) => setWho(e.target.value)}>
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
        </Field>
        <Field label="Title" htmlFor="tk-title" className="md:col-span-2">
          <Input id="tk-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={TASK_KINDS[kind].label} maxLength={140} />
        </Field>
        <Field label="What needs to be done" htmlFor="tk-ins" className="md:col-span-2">
          <Textarea id="tk-ins" value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={2000} />
        </Field>
        <Field label="Steps (one per line)" htmlFor="tk-steps" hint="They tick these off in their report.">
          <Textarea id="tk-steps" value={steps} onChange={(e) => setSteps(e.target.value)} placeholder={"Consent check\nTest patch\nFull pass"} />
        </Field>
        <Field label="Settings / parameters" htmlFor="tk-params" hint="label: value, one per line">
          <Textarea id="tk-params" value={params} onChange={(e) => setParams(e.target.value)} placeholder={"Device: Diode 808nm\nFluence: 18 J/cm2"} />
        </Field>
        <Field label="Due" htmlFor="tk-due">
          <Input id="tk-due" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
        </Field>
        <Field label="Priority" htmlFor="tk-pri">
          <Select id="tk-pri" value={priority} onChange={(e) => setPriority(e.target.value as "normal" | "urgent")}>
            <option value="normal">Normal</option>
            <option value="urgent">Urgent</option>
          </Select>
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button type="button" size="sm" onClick={submit} pending={pending}>
          {pending ? "Sending…" : "Send task"}
        </Button>
      </div>
    </div>
  );
}
