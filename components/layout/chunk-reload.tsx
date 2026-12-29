"use client";

import { useEffect } from "react";
import { isChunkError, recoverFromChunkError } from "@/lib/chunk-recovery";

/**
 * After a deploy, a tab can ask for a script file that is missing or was cached as a 404 mid-deploy
 * ("Failed to fetch dynamically imported module") and the page breaks. Vite reports some of these as
 * `vite:preloadError`, others surface as unhandled promise rejections; React render failures are
 * handled by app/error.tsx. Each repairs the cached scripts and reloads (see lib/chunk-recovery.ts).
 */
export function ChunkReload() {
  useEffect(() => {
    const onPreload = (e: Event) => {
      const err = (e as Event & { payload?: unknown }).payload ?? e;
      if (recoverFromChunkError(isChunkError(err) ? err : new Error("Failed to fetch dynamically imported module"))) e.preventDefault();
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      if (isChunkError(e.reason) && recoverFromChunkError(e.reason)) e.preventDefault();
    };
    const onError = (e: ErrorEvent) => {
      if (isChunkError(e.error ?? e.message)) recoverFromChunkError(e.error ?? new Error(e.message));
    };
    window.addEventListener("vite:preloadError", onPreload);
    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("error", onError);
    return () => {
      window.removeEventListener("vite:preloadError", onPreload);
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("error", onError);
    };
  }, []);
  return null;
}
