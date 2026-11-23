"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { Chips, GENDER_OPTIONS, HealthFields, type FormValues } from "@/components/portal/health-fields";
import { healthErrors } from "@/lib/portal-health";
import { saveMyHealth } from "../../../portal-actions";

export function HealthForm({ initial, genderLocked, next }: { initial: FormValues; genderLocked: boolean; next: string | null }) {
  const router = useRouter();
  const [v, setV] = useState<FormValues>(initial);
  const [err, setErr] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (k: string, val: string) => {
    setV((x) => ({ ...x, [k]: val }));
    setErr((e) => (e[k] ? { ...e, [k]: "" } : e));
  };
  const save = () => {
    const e = healthErrors(v);
    if (!v.gender) e.gender = "Choose your gender.";
    if (Object.values(e).some(Boolean)) return setErr(e);
    setMsg(null);
    start(async () => {
      const r = await saveMyHealth(v);
      if (r.fieldErrors) setErr(r.fieldErrors);
      if (r.error) setMsg({ tone: "error", text: r.error });
      if (r.ok) {
        setMsg({ tone: "success", text: r.ok });
        if (next) router.push(next);
      }
    });
  };
  return (
    <div className="flex flex-col gap-5">
      {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
      {!genderLocked && <Chips name="gender" label="Gender" value={v.gender} onChange={(x) => set("gender", x)} options={GENDER_OPTIONS} error={err.gender} />}
      <HealthFields v={v} set={set} err={err} />
      <Button type="button" onClick={save} pending={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? "Saving…" : next ? "Save & continue" : "Save health details"}
      </Button>
    </div>
  );
}
