"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { savePortalSettings } from "./actions";

export function PortalSettingsForm({ initial }: { initial: { rescheduleHours: number; cancelHours: number; advanceRupees: number; shopEnabled: boolean } }) {
  const [v, setV] = useState(initial);
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-4 p-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Reschedule online up to (hours before)" htmlFor="pt-r">
          <Input id="pt-r" inputMode="numeric" value={String(v.rescheduleHours)} onChange={(e) => setV({ ...v, rescheduleHours: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
        </Field>
        <Field label="Cancel online up to (hours before)" htmlFor="pt-c">
          <Input id="pt-c" inputMode="numeric" value={String(v.cancelHours)} onChange={(e) => setV({ ...v, cancelHours: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
        </Field>
        <Field label="Advance to confirm an online booking (₹)" htmlFor="pt-a" hint="0 = no advance. Needs Razorpay.">
          <Input id="pt-a" inputMode="decimal" value={String(v.advanceRupees)} onChange={(e) => setV({ ...v, advanceRupees: Number(e.target.value) || 0 })} />
        </Field>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={v.shopEnabled} onChange={(e) => setV({ ...v, shopEnabled: e.target.checked })} />
        <span>
          <span className="font-semibold">Online shop open</span>
          <span className="block text-xs text-text-muted">Patients order products in the portal and collect them at a branch.</span>
        </span>
      </label>
      {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
      <Button
        type="button"
        className="self-end"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await savePortalSettings(v);
            setMsg(r.error ? { tone: "error", text: r.error } : { tone: "success", text: r.ok ?? "Saved." });
          })
        }
      >
        Save portal rules
      </Button>
    </div>
  );
}
