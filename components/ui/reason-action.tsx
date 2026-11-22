"use client";

import { useState, useTransition } from "react";
import { buttonClass } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { cn } from "@/lib/utils";

/**
 * A button for an action that needs a written reason (void, reverse, cancel, discontinue).
 * Opens a small inline box instead of a browser pop-up; nothing runs until the reason is typed and confirmed.
 */
export function ReasonAction({
  label,
  question,
  placeholder,
  confirmLabel,
  run,
  className,
  align = "end",
}: {
  label: string;
  question: string;
  placeholder?: string;
  confirmLabel?: string;
  run: (reason: string) => Promise<{ error?: string }>;
  className?: string;
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open)
    return (
      <button type="button" className={className ?? buttonClass("ghost", "sm", "text-destructive")} onClick={() => (setOpen(true), setError(null))}>
        {label}
      </button>
    );

  const submit = () => {
    if (!reason.trim()) return setError("Type a reason first.");
    setError(null);
    start(async () => {
      const res = await run(reason.trim());
      if (res.error) setError(res.error);
      else (setOpen(false), setReason(""));
    });
  };

  return (
    <span className={cn("flex w-full max-w-sm flex-col gap-1.5 rounded-[var(--radius-control)] border border-destructive/40 bg-surface p-2.5 text-left", align === "end" ? "ml-auto" : "")}>
      <span className="text-xs font-semibold text-text">{question}</span>
      <Input
        autoFocus
        value={reason}
        placeholder={placeholder}
        maxLength={300}
        className="h-8"
        onChange={(e) => setReason(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
          if (e.key === "Escape") setOpen(false);
        }}
      />
      <span className="flex items-center gap-2">
        <button type="button" disabled={pending} className={buttonClass("destructive", "sm")} onClick={submit}>
          {pending ? "Working…" : (confirmLabel ?? label)}
        </button>
        <button type="button" disabled={pending} className={buttonClass("ghost", "sm")} onClick={() => setOpen(false)}>
          Keep it
        </button>
      </span>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}
