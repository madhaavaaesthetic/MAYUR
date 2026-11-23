"use client";

import { useState, useTransition } from "react";
import { Lock } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { closeDay } from "./actions";

/** Close the day: asks inline (no browser pop-up) because payments for the day lock afterwards. */
export function CloseDayButton({ branchId, day, collected }: { branchId: string; day: string; collected: string }) {
  const [pending, start] = useTransition();
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-2">
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
      {sure ? (
        <>
          <span className="text-xs text-text">Close the day with {collected} collected? After this only a super admin can change today&apos;s payments.</span>
          <button
            type="button"
            disabled={pending}
            className={buttonClass("primary", "sm")}
            onClick={() => {
              setError(null);
              start(async () => {
                const res = await closeDay(branchId, day);
                if (res.error) setError(res.error);
                else setSure(false);
              });
            }}
          >
            <Lock className="size-3.5" aria-hidden /> {pending ? "Closing…" : "Yes, close day"}
          </button>
          <button type="button" disabled={pending} className={buttonClass("ghost", "sm")} onClick={() => setSure(false)}>
            Not yet
          </button>
        </>
      ) : (
        <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setSure(true)}>
          <Lock className="size-3.5" aria-hidden /> Close day
        </button>
      )}
    </span>
  );
}
