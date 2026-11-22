"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FormMessage, Input, Textarea } from "@/components/ui/form";
import { saveServiceSop } from "./actions";

type Values = { equipmentKind: string; preparation: string; aftercare: string; protocol: string; portalBookable: boolean };

export function ServiceSopForm({ serviceId, canEdit, equipmentKinds, initial }: { serviceId: string; canEdit: boolean; equipmentKinds: string[]; initial: Values }) {
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<Values>) => setV((x) => ({ ...x, ...patch }));
  return (
    <Card className="flex flex-col gap-4 p-5">
      <Field label="Machine type needed" htmlFor="sv-eq" hint="When set, the treatment record must name a machine of this type, e.g. laser, hydrafacial, microneedling. Leave empty if none.">
        <Input id="sv-eq" list="sv-eq-kinds" value={v.equipmentKind} onChange={(e) => set({ equipmentKind: e.target.value })} disabled={!canEdit} maxLength={40} />
        <datalist id="sv-eq-kinds">
          {equipmentKinds.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>
      </Field>
      <Field label="Patient preparation" htmlFor="sv-prep" hint="Shown at booking, e.g. no retinoids 5 days before, come with clean hair, avoid sun exposure.">
        <Textarea id="sv-prep" rows={4} value={v.preparation} onChange={(e) => set({ preparation: e.target.value })} disabled={!canEdit} maxLength={3000} />
      </Field>
      <Field label="Doctor-approved aftercare" htmlFor="sv-after" hint="Prefilled on the treatment record and explained to the patient.">
        <Textarea id="sv-after" rows={5} value={v.aftercare} onChange={(e) => set({ aftercare: e.target.value })} disabled={!canEdit} maxLength={3000} />
      </Field>
      <Field label="Procedure protocol" htmlFor="sv-proto" hint="Steps, standard parameters and precautions, as approved by the Medical Director.">
        <Textarea id="sv-proto" rows={8} value={v.protocol} onChange={(e) => set({ protocol: e.target.value })} disabled={!canEdit} maxLength={8000} />
      </Field>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={v.portalBookable} onChange={(e) => set({ portalBookable: e.target.checked })} disabled={!canEdit} />
        <span>
          <span className="font-semibold">Patients can book this online</span>
          <span className="block text-xs text-text-muted">Shown in the patient portal booking at branches where it has a price.</span>
        </span>
      </label>
      {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
      {canEdit ? (
        <Button
          type="button"
          className="self-end"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await saveServiceSop(serviceId, v);
              setMsg(res.error ? { tone: "error", text: res.error } : { tone: "success", text: "Saved. All branches use this from now on." });
            })
          }
        >
          {pending ? "Saving…" : "Save protocol"}
        </Button>
      ) : (
        <p className="text-xs text-text-muted">Read-only: only the Medical Director / Super Admin changes clinical protocols.</p>
      )}
    </Card>
  );
}
