"use client";

import { useEffect } from "react";

/**
 * After a deploy, a tab opened on the previous version can ask for a script file that no longer exists
 * ("Failed to fetch dynamically imported module") and the page breaks. Vite reports this as
 * `vite:preloadError`; reload once to pick up the new version. The session flag stops a reload loop
 * if the file is genuinely missing.
 */
export function ChunkReload() {
  useEffect(() => {
    const KEY = "mayur:chunk-reload";
    const reloadOnce = (e?: Event) => {
      try {
        const last = Number(sessionStorage.getItem(KEY) ?? 0);
        if (Date.now() - last < 30_000) return; // already tried just now
        sessionStorage.setItem(KEY, String(Date.now()));
      } catch {
        /* storage blocked: still reload once per page life */
      }
      e?.preventDefault?.();
      window.location.reload();
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const msg = String((e.reason as { message?: string } | undefined)?.message ?? e.reason ?? "");
      if (/Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(msg)) reloadOnce();
    };
    window.addEventListener("vite:preloadError", reloadOnce);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("vite:preloadError", reloadOnce);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
