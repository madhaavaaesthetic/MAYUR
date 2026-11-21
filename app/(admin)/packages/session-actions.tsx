"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { CalendarPlus, Check, MoveRight, PencilLine } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { FormMessage, Input } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { completeSessionWithDetails, moveSession, sendSessionSignoffOtp, setPackageStatus } from "./actions";

export type BodyPart = { id: string; name: string; parentId: string | null };

/** Body areas, note and optional patient OTP sign-off for one session. */
function CompletePanel({
  sessionId,
  seq,
  bodyParts,
  initialParts,
  signoffEnabled,
  detailsOnly,
  onClose,
}: {
  sessionId: string;
  seq: number;
  bodyParts: BodyPart[];
  initialParts: string[];
  signoffEnabled: boolean;
  detailsOnly: boolean;
  onClose: () => void;
}) {
  const [parts, setParts] = useState<Set<string>>(new Set(initialParts));
  const [note, setNote] = useState("");
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const groups = useMemo(() => {
    const parents = bodyParts.filter((b) => !b.parentId);
    return parents.map((p) => ({ parent: p, children: bodyParts.filter((b) => b.parentId === p.id) }));
  }, [bodyParts]);
  const toggle = (id: string) => setParts((s) => (s.has(id) ? (s.delete(id), new Set(s)) : new Set(s.add(id))));

  return (
    <div className="mt-2 w-full rounded-[var(--radius-control)] border border-border bg-shell p-3 text-left">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-muted">
        {detailsOnly ? `Session ${seq} details` : `Complete session ${seq}`} · body areas treated
      </p>
      {error && (
        <div className="mb-2">
          <FormMessage>{error}</FormMessage>
        </div>
      )}
      <div className="flex flex-col gap-2">
        {groups.map(({ parent, children }) => (
          <div key={parent.id} className="flex flex-wrap items-center gap-1.5">
            {[parent, ...children].map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => toggle(b.id)}
                aria-pressed={parts.has(b.id)}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 text-xs",
                  b.id === parent.id && "font-semibold",
                  parts.has(b.id) ? "border-primary bg-[#E3EEF9] text-peacock-deep" : "border-border bg-surface text-text-muted hover:text-text",
                )}
              >
                {b.name}
              </button>
            ))}
          </div>
        ))}
      </div>
      <Input className="mt-3 h-9" placeholder="Notes (product, dose, settings, reaction…)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />

      {signoffEnabled && !detailsOnly && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          {otpSentTo ? (
            <>
              <span className="text-text-muted">Code sent to {otpSentTo}</span>
              <Input className="h-9 w-28 tabular-nums" inputMode="numeric" placeholder="Code" value={otp} onChange={(e) => setOtp(e.target.value)} maxLength={6} />
            </>
          ) : (
            <button
              type="button"
              disabled={pending}
              className={buttonClass("secondary", "sm")}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const res = await sendSessionSignoffOtp(sessionId);
                  if (res.error) setError(res.error);
                  else setOtpSentTo(res.masked ?? "the patient");
                })
              }
            >
              Patient sign-off: send OTP
            </button>
          )}
          <span className="text-xs text-text-faint">Optional</span>
        </div>
      )}

      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={buttonClass("ghost", "sm")}>
          Cancel
        </button>
        <button
          type="button"
          disabled={pending}
          className={buttonClass("primary", "sm")}
          onClick={() =>
            start(async () => {
              setError(null);
              const res = await completeSessionWithDetails(sessionId, { bodyPartIds: [...parts], note, otp: otp.trim() || null });
              if (res.error) setError(res.error);
              else onClose();
            })
          }
        >
          {pending ? "Saving…" : detailsOnly ? "Save details" : otp.trim() ? "Verify & complete" : "Mark done"}
        </button>
      </div>
    </div>
  );
}

export function SessionActions({
  instanceId,
  sessionId,
  seq,
  plannedDate,
  status,
  bookHref,
  canEdit,
  canBook,
  bodyParts,
  initialParts,
  signoffEnabled,
}: {
  instanceId: string;
  sessionId: string;
  seq: number;
  plannedDate: string | null;
  status: string;
  bookHref: string;
  canEdit: boolean;
  canBook: boolean;
  bodyParts: BodyPart[];
  initialParts: string[];
  signoffEnabled: boolean;
}) {
  const [mode, setMode] = useState<"idle" | "move" | "complete">("idle");
  const [newDate, setNewDate] = useState(plannedDate ?? "");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const open = status === "pending" || status === "missed";
  const completed = status === "completed";

  if (mode === "complete") {
    return (
      <CompletePanel
        sessionId={sessionId}
        seq={seq}
        bodyParts={bodyParts}
        initialParts={initialParts}
        signoffEnabled={signoffEnabled}
        detailsOnly={completed}
        onClose={() => setMode("idle")}
      />
    );
  }
  if (completed) {
    return canEdit ? (
      <button type="button" onClick={() => setMode("complete")} className={buttonClass("ghost", "sm")} title="Body areas and notes">
        <PencilLine className="size-3.5" aria-hidden /> {initialParts.length ? "Edit details" : "Add details"}
      </button>
    ) : null;
  }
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
          <Link href={`/treatments/new?session=${sessionId}`} className={buttonClass("ghost", "sm")} title="Record the treatment (SOP) and mark the session done">
            <Check className="size-3.5" aria-hidden /> Complete
          </Link>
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
