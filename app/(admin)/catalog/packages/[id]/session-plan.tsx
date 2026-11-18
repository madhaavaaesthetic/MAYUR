"use client";

import { useState, useTransition } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { savePackagePlan } from "./actions";

type Service = { id: string; name: string; category: string; duration: number };
type Session = { name: string; gapDays: number; serviceIds: string[] };

export function SessionPlan({ packageId, services, initial, canEdit }: { packageId: string; services: Service[]; initial: Session[]; canEdit: boolean }) {
  const [rows, setRows] = useState<Session[]>(initial.length ? initial : [{ name: "Session 1", gapDays: 0, serviceIds: [] }]);
  const [open, setOpen] = useState<number | null>(0);
  const [cat, setCat] = useState<string>(services[0]?.category ?? "");
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const categories = [...new Set(services.map((s) => s.category))];
  const set = (i: number, patch: Partial<Session>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const minutes = (s: Session) => s.serviceIds.reduce((m, id) => m + (services.find((x) => x.id === id)?.duration ?? 0), 0);
  let day = 0;

  return (
    <div className="flex flex-col gap-3">
      {rows.map((s, i) => {
        day += i === 0 ? 0 : s.gapDays;
        const isOpen = open === i;
        return (
          <Card key={i} className={cn("p-4", isOpen && "ring-2 ring-primary/30")}>
            <div className="flex flex-wrap items-center gap-3">
              <span className="grid size-7 place-items-center rounded-full bg-peacock text-xs font-bold text-white">{i + 1}</span>
              <button type="button" onClick={() => setOpen(isOpen ? null : i)} className="min-w-0 flex-1 text-left">
                <span className="font-semibold text-text">{s.name || `Session ${i + 1}`}</span>
                <span className="block text-xs text-text-muted">
                  Day {day}
                  {i > 0 ? ` · ${s.gapDays} days after session ${i}` : ""} · {s.serviceIds.length} service{s.serviceIds.length === 1 ? "" : "s"} · {minutes(s)} min
                </span>
              </button>
              {canEdit && (
                <span className="flex gap-1">
                  <button type="button" title="Duplicate" onClick={() => setRows((r) => [...r.slice(0, i + 1), { ...s, name: `Session ${r.length + 1}` }, ...r.slice(i + 1)])} className="rounded p-1.5 text-text-muted hover:text-text">
                    <Copy className="size-4" aria-hidden />
                    <span className="sr-only">Duplicate session</span>
                  </button>
                  <button type="button" title="Remove" disabled={rows.length === 1} onClick={() => setRows((r) => r.filter((_, j) => j !== i))} className="rounded p-1.5 text-text-muted hover:text-destructive disabled:opacity-30">
                    <Trash2 className="size-4" aria-hidden />
                    <span className="sr-only">Remove session</span>
                  </button>
                </span>
              )}
            </div>
            {isOpen && (
              <div className="mt-4 flex flex-col gap-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Session name" htmlFor={`sn-${i}`} required>
                    <Input id={`sn-${i}`} value={s.name} onChange={(e) => set(i, { name: e.target.value })} disabled={!canEdit} />
                  </Field>
                  <Field label="Gap days" htmlFor={`sg-${i}`} hint={i === 0 ? "The first session starts on the start date." : "Days after the previous session."} required>
                    <Input id={`sg-${i}`} type="number" min={0} max={365} value={i === 0 ? 0 : s.gapDays} onChange={(e) => set(i, { gapDays: Math.max(0, Math.min(365, Number(e.target.value) || 0)) })} disabled={!canEdit || i === 0} />
                  </Field>
                </div>
                <div>
                  <p className="mb-1.5 text-[13px] font-semibold text-text">Services</p>
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {categories.map((c) => (
                      <button key={c} type="button" onClick={() => setCat(c)} className={cn("rounded-full px-3 py-1 text-xs font-semibold", cat === c ? "bg-peacock text-white" : "bg-surface-sunken text-text-muted")}>
                        {c}
                      </button>
                    ))}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {services
                      .filter((x) => x.category === cat)
                      .map((x) => (
                        <label key={x.id} className={cn("flex items-center gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-sm", s.serviceIds.includes(x.id) ? "border-primary bg-[#E3EEF9]" : "border-border")}>
                          <input
                            type="checkbox"
                            disabled={!canEdit}
                            checked={s.serviceIds.includes(x.id)}
                            onChange={(e) => set(i, { serviceIds: e.target.checked ? [...s.serviceIds, x.id] : s.serviceIds.filter((y) => y !== x.id) })}
                          />
                          <span className="flex-1">{x.name}</span>
                          <span className="text-xs text-text-muted">{x.duration} min</span>
                        </label>
                      ))}
                  </div>
                </div>
              </div>
            )}
          </Card>
        );
      })}
      {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
      {canEdit && (
        <div className="flex flex-wrap justify-between gap-2">
          <button type="button" onClick={() => (setRows((r) => [...r, { name: `Session ${r.length + 1}`, gapDays: r.at(-1)?.gapDays || 21, serviceIds: r.at(-1)?.serviceIds ?? [] }]), setOpen(rows.length))} className="inline-flex items-center gap-1.5 text-sm font-semibold text-peacock hover:underline">
            <Plus className="size-4" aria-hidden /> Add session
          </button>
          <Button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await savePackagePlan(packageId, rows);
                setMsg(res.error ? { tone: "error", text: res.error } : { tone: "success", text: `Saved: ${rows.length} sessions. Packages sold from now on use this plan.` });
              })
            }
          >
            {pending ? "Saving…" : "Save session plan"}
          </Button>
        </div>
      )}
    </div>
  );
}
