// Pure helpers for lib/once.ts (kept separate so they can be tested without a server).

/** A result that only reports an error (nothing was created): the save can be tried again. */
export function isFailure(result: unknown): boolean {
  if (!result || typeof result !== "object") return false;
  const r = result as Record<string, unknown>;
  if (!r.error) return false;
  return Object.entries(r).every(([k, v]) => k === "error" || v === undefined || v === null || v === false || v === "");
}

/** Where a thrown redirect() was going, or null if the error isn't a redirect. */
export function redirectTarget(e: unknown): string | null {
  const digest = (e as { digest?: unknown } | null)?.digest;
  if (typeof digest !== "string" || !digest.startsWith("NEXT_REDIRECT")) return null;
  const raw = digest.split(";")[2];
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
