"use client";

import { useState, useTransition } from "react";
import { TriangleAlert } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { setAlertNote } from "@/app/(admin)/patients/actions";

/** Banner for the patient's "see before every visit" note; editable where allowed. */
export function AlertNote({ patientId, note, canEdit }: { patientId: string; note: string | null; canEdit: boolean }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (editing) {
    return (
      <div className="mb-5 flex flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-status-scheduled bg-status-scheduled-tint px-4 py-3">
        <Input aria-label="Alert note" autoFocus value={value} onChange={(e) => setValue(e.target.value)} maxLength={300} placeholder="e.g. Allergic to lidocaine · prefers a female therapist" className="h-9 min-w-64 flex-1" />
        <button
          type="button"
          disabled={pending}
          className={buttonClass("primary", "sm")}
          onClick={() =>
            start(async () => {
              const res = await setAlertNote(patientId, value);
              if (res.error) setError(res.error);
              else setEditing(false);
            })
          }
        >
          Save
        </button>
        <button type="button" onClick={() => setEditing(false)} className="text-sm font-semibold text-text-muted hover:underline">
          Cancel
        </button>
        {error && <span className="w-full text-xs text-destructive">{error}</span>}
      </div>
    );
  }
  if (!note) {
    return canEdit ? (
      <button type="button" onClick={() => setEditing(true)} className="mb-4 text-sm font-semibold text-peacock hover:underline">
        + Add a note to show before every appointment
      </button>
    ) : null;
  }
  return (
    <div role="note" className="mb-5 flex items-start gap-3 rounded-[var(--radius-control)] border border-status-scheduled bg-status-scheduled-tint px-4 py-3 text-sm text-status-scheduled">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span className="flex-1 font-semibold">{note}</span>
      {canEdit && (
        <button type="button" onClick={() => setEditing(true)} className="text-xs font-semibold underline">
          Edit
        </button>
      )}
    </div>
  );
}
