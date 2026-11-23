"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, buttonClass } from "@/components/ui/button";
import { FormMessage, Input } from "@/components/ui/form";
import { erasePatient, resolveDataRequest } from "./actions";

function useRun() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; ok?: string }>) =>
    start(async () => {
      setError(null);
      setOk(null);
      const r = await fn();
      if (r.error) setError(r.error);
      else {
        setOk(r.ok ?? null);
        router.refresh();
      }
    });
  return { error, ok, pending, run };
}

export function RequestActions({ id, kind, status, patientId }: { id: string; kind: string; status: string; patientId: string }) {
  const [note, setNote] = useState("");
  const [erase, setErase] = useState(false);
  const [code, setCode] = useState("");
  const { error, ok, pending, run } = useRun();
  if (status === "done" || status === "rejected") return null;
  return (
    <div className="mt-2 flex flex-col gap-2">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Note to the patient" placeholder="Note to the patient (what was done / why declined)" value={note} onChange={(e) => setNote(e.target.value)} className="h-8 min-w-64 flex-1 text-xs" maxLength={1000} />
        {status === "pending" && (
          <Button type="button" size="sm" variant="secondary" pending={pending} onClick={() => run(() => resolveDataRequest(id, "in_progress", note))}>
            Acknowledge
          </Button>
        )}
        {kind !== "erasure" && (
          <Button type="button" size="sm" pending={pending} onClick={() => run(() => resolveDataRequest(id, "done", note))}>
            Mark done
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" pending={pending} onClick={() => run(() => resolveDataRequest(id, "rejected", note))}>
          Decline
        </Button>
        {kind === "erasure" && !erase && (
          <Button type="button" size="sm" variant="destructive" onClick={() => setErase(true)}>
            Erase…
          </Button>
        )}
      </div>
      {erase && (
        <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-destructive/40 bg-status-no-show-tint p-3 text-xs">
          <p>
            This removes the patient&apos;s name, contact details, date of birth, medical history, photos and portal login. Bills, payments, clinical records and signed consents stay (legal
            retention) under an anonymous record. It cannot be undone.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Input aria-label="Type the patient number to confirm" placeholder="Type the patient number" value={code} onChange={(e) => setCode(e.target.value)} className="h-8 w-48 text-xs" />
            <Button type="button" size="sm" variant="destructive" pending={pending} disabled={!code || note.trim().length < 5} onClick={() => run(() => erasePatient(patientId, id, note || "Patient request", code))}>
              Erase permanently
            </Button>
            <button type="button" className={buttonClass("ghost", "xs")} onClick={() => setErase(false)}>
              Cancel
            </button>
          </div>
          {note.trim().length < 5 && <span className="text-text-muted">Write the reason in the note box first.</span>}
        </div>
      )}
    </div>
  );
}
