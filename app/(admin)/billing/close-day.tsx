"use client";

import { useState, useTransition } from "react";
import { Lock } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { closeDay } from "./actions";

export function CloseDayButton({ branchId, day, collected }: { branchId: string; day: string; collected: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex items-center gap-2">
      {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
      <button
        type="button"
        disabled={pending}
        className={buttonClass("secondary", "sm")}
        onClick={() => {
          if (!window.confirm(`Close the day with ${collected} collected? Payments for this day can then only be changed by a super admin.`)) return;
          setError(null);
          start(async () => {
            const res = await closeDay(branchId, day);
            if (res.error) setError(res.error);
          });
        }}
      >
        <Lock className="size-3.5" aria-hidden /> {pending ? "Closing…" : "Close day"}
      </button>
    </span>
  );
}
