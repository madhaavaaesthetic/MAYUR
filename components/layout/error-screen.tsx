"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { isChunkError, recoverFromChunkError, repairAndReload } from "@/lib/chunk-recovery";

/**
 * What a page shows when it fails to render (app/error.tsx and app/global-error.tsx).
 * If the failure is a script file that could not load (typically right after a deploy), it repairs the
 * browser's cached copies and reloads by itself; the Reload button does the same repair.
 */
export function ErrorScreen({ error }: { error: Error & { digest?: string } }) {
  const chunk = isChunkError(error);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    console.error(error);
    if (chunk && recoverFromChunkError(error)) setUpdating(true);
  }, [error, chunk]);

  const reload = () => {
    setUpdating(true);
    if (chunk) void repairAndReload(error);
    else window.location.reload();
  };
  const back = () => (window.history.length > 1 ? window.history.back() : (window.location.href = "/"));

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="w-full max-w-sm text-center">
        {updating ? (
          <>
            <Loader2 className="mx-auto size-8 animate-spin text-primary" aria-hidden />
            <h1 className="mt-4 text-lg font-semibold text-text">Loading the latest version…</h1>
            <p className="mt-1 text-sm text-text-muted">MAYUR was just updated. This takes a few seconds.</p>
          </>
        ) : (
          <>
            <AlertTriangle className="mx-auto size-8 text-destructive" aria-hidden />
            <h1 className="mt-4 text-lg font-semibold text-text">This page couldn’t load</h1>
            <p className="mt-1 text-sm text-text-muted">
              {chunk ? "MAYUR was just updated. Reload to get the latest version." : error.digest ? "A server error occurred. Reload to try again." : "Reload to try again, or go back."}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <button type="button" onClick={reload} className="h-9 rounded-[var(--radius-control)] bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover">
                Reload
              </button>
              <button type="button" onClick={back} className="h-9 rounded-[var(--radius-control)] border border-border bg-surface px-4 text-sm font-semibold text-text hover:bg-surface-sunken">
                Back
              </button>
            </div>
            {error.digest && <p className="mt-6 text-xs text-text-muted">Error {error.digest}</p>}
          </>
        )}
      </div>
    </div>
  );
}
