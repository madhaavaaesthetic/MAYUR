"use client";

// Real-time saving for forms.
// • useAutosave: edits to records that already exist (catalog prices, session plans, SOPs) are saved to the
//   server a moment after the user stops typing. Saves never overlap, the latest value always wins, a
//   pending save is sent when the page is left, and the browser warns before closing with unsaved changes.
// • useDraft: forms that create something on submit (a bill, a booking, a consult note) keep an unsent draft
//   in this tab, so navigating away or reloading doesn't lose the work. See lib/draft-store.ts.

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Loader2, RotateCcw } from "lucide-react";
import { claimDrafts, clearDrafts, readDraft, removeDraft, stableJson, writeDraft, type DraftStore } from "@/lib/draft-store";
import { cn } from "@/lib/utils";

// ───────────── Drafts ─────────────

const DraftOwner = createContext<string | null>(null);

/** Wraps the staff app: drafts belong to the signed-in staff member, and are dropped if someone else signs in. */
export function DraftScope({ ownerId, children }: { ownerId: string; children: React.ReactNode }) {
  return <DraftOwner.Provider value={ownerId}>{children}</DraftOwner.Provider>;
}

function sessionStore(): DraftStore | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null; // storage disabled
  }
}

/** Sign-out: forget every draft in this tab. */
export function forgetDrafts() {
  const s = sessionStore();
  if (s) clearDrafts(s);
}

export type DraftControls = {
  /** When a draft was restored on opening the form (ms), until it is discarded or sent. */
  restoredAt: number | null;
  /** Throws the restored draft away and puts the form back as it was. */
  discard: () => void;
  /** Call just before sending the form: removes the draft and stops keeping one. */
  suspend: () => void;
  /** Call if sending failed: keeps the draft again, starting with the current values. */
  resume: () => void;
  /** Call once sent and saved: what's on screen is now the saved state. */
  settle: () => void;
};

/**
 * Keeps `value` (plain JSON) as a draft under `key` while it differs from how the form opened, and on
 * opening puts a saved draft back with `apply`. `key` null turns drafts off (e.g. read-only screens).
 */
export function useDraft<T>(key: string | null, value: T, apply: (data: T) => void, delay = 300): DraftControls {
  const owner = useContext(DraftOwner);
  const fullKey = owner && key ? key : null;
  const json = stableJson(value);
  const initial = useRef(json); // how the form opened: matching it means "nothing to keep"
  const latest = useRef(json);
  latest.current = json;
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const ready = useRef(false); // no writes before the restore check, so the opening values can't overwrite a draft
  const suspended = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [restoredAt, setRestoredAt] = useState<number | null>(null);

  const persist = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const s = sessionStore();
    if (!s || !fullKey || !ready.current || suspended.current) return;
    if (latest.current === initial.current) removeDraft(s, fullKey);
    else writeDraft(s, fullKey, JSON.parse(latest.current) as T);
  }, [fullKey]);

  // Restore once per key. With nothing to restore, the baseline is taken once the form's own opening
  // effects have run (defaults it fills in itself, e.g. a duration from the chosen services, are not edits).
  useEffect(() => {
    ready.current = false;
    const s = sessionStore();
    if (!s || !fullKey || !owner) return;
    claimDrafts(s, owner);
    const d = readDraft<T>(s, fullKey);
    if (d && stableJson(d.data) !== initial.current) {
      applyRef.current(d.data);
      setRestoredAt(d.at);
      ready.current = true;
      return;
    }
    const t = setTimeout(() => {
      initial.current = latest.current;
      ready.current = true;
    }, 0);
    return () => clearTimeout(t);
  }, [fullKey, owner]);

  // Keep the draft in step with the form.
  useEffect(() => {
    if (!fullKey || suspended.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(persist, delay);
  }, [json, fullKey, delay, persist]);

  // Leaving the page or the tab: write what's pending now.
  useEffect(() => {
    const flush = () => timer.current && persist();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [persist]);

  return {
    restoredAt,
    discard: () => {
      const s = sessionStore();
      if (s && fullKey) removeDraft(s, fullKey);
      ready.current = false;
      applyRef.current(JSON.parse(initial.current) as T);
      setRestoredAt(null);
      setTimeout(() => {
        initial.current = latest.current;
        ready.current = true;
        if (s && fullKey) removeDraft(s, fullKey);
      }, 0);
    },
    suspend: () => {
      suspended.current = true;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const s = sessionStore();
      if (s && fullKey) removeDraft(s, fullKey);
    },
    resume: () => {
      suspended.current = false;
      persist();
    },
    settle: () => {
      initial.current = latest.current;
      suspended.current = false;
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const s = sessionStore();
      if (s && fullKey) removeDraft(s, fullKey);
      setRestoredAt(null);
    },
  };
}

const isRedirect = (e: unknown) => {
  const d = (e as { digest?: unknown } | null)?.digest;
  return (typeof d === "string" && d.startsWith("NEXT_REDIRECT")) || (e instanceof Error && e.message === "NEXT_REDIRECT");
};

/**
 * Sends a form that has a draft: the draft is dropped while sending, dropped for good when it worked
 * (including when the server redirects), and kept again if it failed, so nothing typed is ever lost.
 */
export async function sendWithDraft<R>(draft: DraftControls, send: () => Promise<R>): Promise<R> {
  draft.suspend();
  try {
    const res = await send();
    const failed = !!res && typeof res === "object" && "error" in res && !!(res as { error?: unknown }).error;
    if (failed) draft.resume();
    else draft.settle();
    return res;
  } catch (e) {
    if (!isRedirect(e)) draft.resume();
    throw e;
  }
}

/** "Restored your unsaved changes from 10:42 · Discard" */
export function DraftNotice({ draft, className }: { draft: DraftControls; className?: string }) {
  if (!draft.restoredAt) return null;
  const at = new Date(draft.restoredAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  return (
    <div role="status" className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[var(--radius-control)] border border-primary/30 bg-primary-tint px-3 py-2 text-[13px] text-text", className)}>
      <RotateCcw className="size-4 shrink-0 text-peacock" aria-hidden />
      <span className="flex-1">Restored the changes you hadn&apos;t saved ({at}).</span>
      <button type="button" onClick={draft.discard} className="font-semibold text-text-muted underline-offset-2 hover:text-destructive hover:underline">
        Discard them
      </button>
    </div>
  );
}

// ───────────── Saving to the server ─────────────

export type SaveState = "saved" | "pending" | "saving" | "error" | "invalid";
type SaveResult = { error?: string } | void | undefined;

export type Autosave = { state: SaveState; message: string | null; savedAt: number | null; retry: () => void };

/**
 * Saves `value` with `save(value, lastSaved)` `delay` ms after it last changed. `validate` returns a
 * message while the value can't be saved yet (it waits instead of sending). `enabled` false: read-only.
 */
export function useAutosave<T>(
  value: T,
  save: (value: T, lastSaved: T) => Promise<SaveResult>,
  { delay = 800, validate, enabled = true }: { delay?: number; validate?: (value: T) => string | null; enabled?: boolean } = {},
): Autosave {
  const json = stableJson(value);
  const saved = useRef(json);
  const latest = useRef({ json, value });
  latest.current = { json, value };
  const saveRef = useRef(save);
  saveRef.current = save;
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const [state, setState] = useState<SaveState>("saved");
  const [message, setMessage] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const invalid = validate ? validate(value) : null;
  const invalidRef = useRef(invalid);
  invalidRef.current = invalid;

  const run = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (inFlight.current || invalidRef.current) return;
    const { json: sending, value: v } = latest.current;
    if (sending === saved.current) {
      if (mounted.current) setState("saved");
      return;
    }
    inFlight.current = true;
    if (mounted.current) setState("saving");
    let error: string | undefined;
    try {
      error = (await saveRef.current(v, JSON.parse(saved.current) as T))?.error;
    } catch {
      error = "Couldn't reach the server. Check the connection.";
    }
    inFlight.current = false;
    if (!error) saved.current = sending;
    if (!mounted.current) return;
    if (error) {
      setState("error");
      setMessage(error);
      return;
    }
    setSavedAt(Date.now());
    setMessage(null);
    // Edited again while saving: save the newer value too.
    if (latest.current.json !== saved.current && !invalidRef.current) {
      setState("pending");
      timer.current = setTimeout(() => void run(), delay);
    } else setState(invalidRef.current ? "invalid" : "saved");
  }, [delay]);

  useEffect(() => {
    if (!enabled) return;
    if (json === saved.current && !inFlight.current) {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      setState("saved");
      return;
    }
    if (invalid) {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      setState("invalid");
      setMessage(invalid);
      return;
    }
    if (inFlight.current) return; // run() picks the new value up when the current save ends
    setState("pending");
    setMessage(null);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void run(), delay);
  }, [json, invalid, enabled, delay, run]);

  // Unsaved work: warn before the tab closes, and send a pending save when the page goes away.
  useEffect(() => {
    if (!enabled) return;
    const unsaved = () => latest.current.json !== saved.current;
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (!unsaved()) return;
      if (timer.current && !invalidRef.current) void run();
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [enabled, run]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (timer.current && !invalidRef.current) void run(); // navigating away inside the app
    };
  }, [run]);

  return { state: enabled ? state : "saved", message, savedAt, retry: () => void run() };
}

/** One line under / beside an auto-saving form. */
export function SaveStatus({ autosave, className, idle }: { autosave: Autosave; className?: string; idle?: string }) {
  const { state, message, savedAt, retry } = autosave;
  const time = savedAt ? new Date(savedAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : null;
  return (
    <span role="status" aria-live="polite" className={cn("inline-flex items-center gap-1.5 text-xs", state === "error" || state === "invalid" ? "text-destructive" : "text-text-muted", className)}>
      {state === "saving" || state === "pending" ? (
        <>
          <Loader2 className="size-3.5 animate-spin" aria-hidden /> Saving…
        </>
      ) : state === "error" ? (
        <>
          <AlertCircle className="size-3.5" aria-hidden /> {message ?? "Couldn't save."}
          <button type="button" onClick={retry} className="font-semibold underline underline-offset-2">
            Try again
          </button>
        </>
      ) : state === "invalid" ? (
        <>
          <AlertCircle className="size-3.5" aria-hidden /> Not saved yet: {message}
        </>
      ) : time ? (
        <>
          <Check className="size-3.5 text-status-completed" aria-hidden /> All changes saved · {time}
        </>
      ) : (
        <>{idle ?? "Changes save automatically."}</>
      )}
    </span>
  );
}

