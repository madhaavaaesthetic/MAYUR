"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, DoorOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { finishConsultation } from "./actions";

/**
 * "Finish visit" for the doctor: closes the consultation here, with or without a procedure. The wording
 * follows the saved outcome: consultation only, treatment recommended (none booked yet), or procedure booked.
 */
export function FinishVisit({
  appointmentId,
  status,
  saved,
  procedureOrdered,
  outcome,
}: {
  appointmentId: string;
  status: string;
  saved: boolean;
  procedureOrdered: boolean;
  outcome: "consult_only" | "treatment";
}) {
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

  const consultOnly = !procedureOrdered && outcome === "consult_only";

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
          : consultOnly
            ? "Advice or medicines only: finish the visit here and reception can bill the consultation."
            : "Treatment was recommended but nothing is booked from here yet. Prescribe it above to book it now, or finish the consultation and the patient can book the treatment later."}
      </p>
      {!saved && <p className="mb-3 text-xs text-text-muted">Save the consultation first.</p>}
      {error && <FormMessage>{error}</FormMessage>}
      <Button type="button" size="sm" variant={consultOnly ? "primary" : "secondary"} onClick={finish} pending={pending} disabled={!saved}>
        {pending ? "Finishing…" : consultOnly ? "Finish — consultation only" : "Finish consultation"}
      </Button>
    </section>
  );
}
