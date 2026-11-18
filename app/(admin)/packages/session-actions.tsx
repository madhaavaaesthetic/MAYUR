"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CalendarPlus, Check, MoveRight } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { completeSession, moveSession, setPackageStatus } from "./actions";

export function SessionActions({
  instanceId,
  sessionId,
  seq,
  plannedDate,
  status,
  bookHref,
  canEdit,
  canBook,
}: {
  instanceId: string;
  sessionId: string;
  seq: number;
  plannedDate: string | null;
  status: string;
  bookHref: string;
  canEdit: boolean;
  canBook: boolean;
}) {
  const [mode, setMode] = useState<"idle" | "move">("idle");
  const [newDate, setNewDate] = useState(plannedDate ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const open = status === "pending" || status === "missed";

  if (!open) return null;
  if (mode === "move") {
    return (
      <span className="flex flex-wrap items-center justify-end gap-2">
        <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} aria-label="New date" className="h-8 rounded-[var(--radius-control)] border border-border bg-shell px-2 text-sm" />
        <button
          type="button"
          disabled={pending || !newDate}
          className={buttonClass("primary", "sm")}
          onClick={() =>
            start(async () => {
              const res = await moveSession(instanceId, seq, newDate, "Moved from patient profile");
              if (res.error) setMsg(res.error);
              else {
                setMsg(res.moved && res.moved > 1 ? `Moved; ${res.moved - 1} later session(s) shifted too` : null);
                setMode("idle");
              }
            })
          }
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={() => setMode("idle")} className="text-xs font-semibold text-text-muted hover:underline">
          Cancel
        </button>
        {msg && <span className="w-full text-right text-xs text-destructive">{msg}</span>}
      </span>
    );
  }
  return (
    <span className="flex flex-wrap items-center justify-end gap-1.5">
      {canBook && (
        <Link href={bookHref} className={buttonClass("secondary", "sm")} title="Book this session">
          <CalendarPlus className="size-3.5" aria-hidden /> Book
        </Link>
      )}
      {canEdit && (
        <>
          <button type="button" onClick={() => setMode("move")} className={buttonClass("ghost", "sm")} title="Change the planned date (later sessions follow)">
            <MoveRight className="size-3.5" aria-hidden /> Move
          </button>
          <button
            type="button"
            disabled={pending}
            className={buttonClass("ghost", "sm")}
            title="Mark done without an appointment"
            onClick={() => {
              if (!window.confirm(`Mark session ${seq} as done?`)) return;
              start(async () => setMsg((await completeSession(sessionId, "")).error ?? null));
            }}
          >
            <Check className="size-3.5" aria-hidden /> Done
          </button>
        </>
      )}
      {msg && <span className="w-full text-right text-xs text-text-muted">{msg}</span>}
    </span>
  );
}

export function PackageStatusActions({ instanceId, status, canEdit, canDiscontinue }: { instanceId: string; status: string; canEdit: boolean; canDiscontinue: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const act = (to: "paused" | "active" | "discontinued", label: string) => () => {
    const reason = window.prompt(`${label}: reason?`);
    if (!reason?.trim()) return;
    start(async () => setError((await setPackageStatus(instanceId, to, reason)).error ?? null));
  };
  if (status === "completed" || status === "discontinued") return null;
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs">
      {canEdit && status === "active" && (
        <button type="button" disabled={pending} onClick={act("paused", "Pause package")} className="font-semibold text-text-muted hover:underline">
          Pause
        </button>
      )}
      {canEdit && status === "paused" && (
        <button type="button" disabled={pending} onClick={act("active", "Resume package")} className="font-semibold text-peacock hover:underline">
          Resume
        </button>
      )}
      {canDiscontinue && (
        <button type="button" disabled={pending} onClick={act("discontinued", "Discontinue package")} className="font-semibold text-destructive hover:underline">
          Discontinue
        </button>
      )}
      {error && <span role="alert" className="text-destructive">{error}</span>}
    </span>
  );
}
