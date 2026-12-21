"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, DoorOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { finishConsultation } from "./actions";

/** "Finish visit" for the doctor: closes the consultation here, with or without a procedure. */
export function FinishVisit({ appointmentId, status, saved, procedureOrdered }: { appointmentId: string; status: string; saved: boolean; procedureOrdered: boolean }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (status === "completed") {
    return (
      <div className="mt-6 flex items-center gap-2 rounded-[var(--radius-card)] border border-status-completed/40 bg-status-completed-tint px-5 py-3 text-sm text-status-completed">
        <CheckCircle2 className="size-4 shrink-0" aria-hidden /> This consultation visit is finished.
      </div>
    );
  }
  if (!["scheduled", "confirmed", "checked_in", "engaged"].includes(status)) return null;

  const finish = () =>
    start(async () => {
      setError(null);
      const res = await finishConsultation(appointmentId);
      if (res.error) return setError(res.error);
      router.refresh();
    });

  return (
    <section className="mt-6 rounded-[var(--radius-card)] border border-border bg-surface p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold text-text">
        <DoorOpen className="size-4 text-primary" aria-hidden /> Finish the visit
      </h2>
      <p className="mb-3 mt-1 text-sm text-text-muted">
        {procedureOrdered
          ? "The procedure has its own appointment and task. Finish this consultation so the patient can go to billing."
          : "The patient doesn't have to take a procedure. If this was advice or medicines only, finish the visit here; reception can bill the consultation."}
      </p>
      {!saved && <p className="mb-3 text-xs text-text-muted">Save the consultation first.</p>}
      {error && <FormMessage>{error}</FormMessage>}
      <Button type="button" size="sm" variant={procedureOrdered ? "secondary" : "primary"} onClick={finish} pending={pending} disabled={!saved}>
        {pending ? "Finishing…" : procedureOrdered ? "Finish consultation" : "Finish — consultation only"}
      </Button>
    </section>
  );
}
