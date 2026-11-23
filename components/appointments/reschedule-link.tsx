"use client";

import { useState, useTransition } from "react";
import { createSelfRescheduleLink } from "@/app/(admin)/appointments/actions";
import { buttonClass } from "@/components/ui/button";

/** Staff copy a self-reschedule link for the patient (shared by email or shown; no WhatsApp/SMS sending). */
export function RescheduleLinkButton({ appointmentId }: { appointmentId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className="flex flex-col gap-1 text-sm">
      {url ? (
        <span className="flex flex-wrap items-center gap-2">
          <input readOnly value={url} className="h-8 w-64 rounded border border-border bg-shell px-2 text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="Self-reschedule link" />
          <button type="button" className="text-xs font-semibold text-peacock" onClick={() => navigator.clipboard?.writeText(url).then(() => setMsg("Copied"))}>
            Copy
          </button>
        </span>
      ) : (
        <button
          type="button"
          disabled={pending}
          className={buttonClass("secondary", "xs", "self-start")}
          onClick={() =>
            start(async () => {
              const r = await createSelfRescheduleLink(appointmentId);
              if (r.url) setUrl(r.url);
              else setMsg(r.error ?? "Couldn't create the link.");
            })
          }
        >
          Patient self-reschedule link
        </button>
      )}
      {msg && <span className="text-xs text-text-muted">{msg}</span>}
    </span>
  );
}
