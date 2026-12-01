"use client";

import { useState, useTransition } from "react";
import { setPatientBranchShare } from "@/app/(admin)/patients/actions";

export type BranchAccessRow = {
  id: string;
  name: string;
  /** How the branch got access: registered | appointment | invoice | order | shared; null = no access. */
  source: string | null;
};

const REASON: Record<string, string> = {
  registered: "registered here",
  appointment: "had an appointment here",
  invoice: "billed here",
  order: "ordered from here",
  shared: "shared by a super admin",
};

/**
 * Which branches can see this patient. Staff only see patients of their own branches; a super admin
 * can share a patient with another branch (e.g. before their first visit there).
 */
export function BranchAccess({ patientId, rows, canShare }: { patientId: string; rows: BranchAccessRow[]; canShare: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="grid gap-2 p-5 pt-0">
      <ul className="grid gap-1.5 text-sm">
        {rows.map((b) => {
          const locked = b.source !== null && b.source !== "shared";
          return (
            <li key={b.id} className="flex items-center gap-2">
              {canShare ? (
                <input
                  type="checkbox"
                  className="size-4 accent-accent"
                  checked={b.source !== null}
                  disabled={locked || pending}
                  aria-label={`${b.name} can see this patient`}
                  onChange={(e) =>
                    start(async () => {
                      setError(null);
                      const r = await setPatientBranchShare(patientId, b.id, e.target.checked);
                      if (r.error) setError(r.error);
                    })
                  }
                />
              ) : (
                <span aria-hidden className={b.source ? "size-2 rounded-full bg-status-completed" : "size-2 rounded-full bg-border"} />
              )}
              <span className={b.source ? "text-text" : "text-text-muted"}>{b.name}</span>
              {b.source && <span className="text-xs text-text-muted">· {REASON[b.source] ?? b.source}</span>}
            </li>
          );
        })}
      </ul>
      {canShare && <p className="text-xs text-text-muted">Tick a branch to let its staff see this patient. A visit or bill there adds it automatically.</p>}
      {error && <p className="text-xs text-status-no-show">{error}</p>}
    </div>
  );
}
