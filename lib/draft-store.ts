// Unsent form drafts, kept in the tab's sessionStorage so that leaving a half-filled bill, booking or consult
// note and coming back (or reloading) doesn't lose it. sessionStorage dies with the tab, so patient data
// doesn't stay on a shared clinic computer; drafts are also dropped on sign-out and when another staff
// member signs in to the same tab. Pure functions: the React hooks are in components/drafts.tsx.

export const DRAFT_PREFIX = "mayur:draft:";
export const DRAFT_OWNER_KEY = "mayur:draft-owner";
/** Drafts older than this are ignored and removed. */
export const DRAFT_MAX_AGE_MS = 12 * 60 * 60 * 1000;

export type DraftStore = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
export type Draft<T> = { v: 1; at: number; data: T };

/** Removes every draft (sign-out, or a different person signing in to the tab). */
export function clearDrafts(store: DraftStore) {
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k?.startsWith(DRAFT_PREFIX)) keys.push(k);
  }
  for (const k of keys) store.removeItem(k);
}

/** Makes the drafts in this tab belong to `ownerId`, dropping any left by someone else. */
export function claimDrafts(store: DraftStore, ownerId: string) {
  if (store.getItem(DRAFT_OWNER_KEY) === ownerId) return;
  clearDrafts(store);
  store.setItem(DRAFT_OWNER_KEY, ownerId);
}

export function readDraft<T>(store: DraftStore, key: string, now = Date.now()): Draft<T> | null {
  const raw = store.getItem(DRAFT_PREFIX + key);
  if (raw == null) return null;
  try {
    const d = JSON.parse(raw) as Partial<Draft<T>>;
    if (d && d.v === 1 && typeof d.at === "number" && "data" in d && now - d.at <= DRAFT_MAX_AGE_MS && d.at <= now + 60_000) {
      return d as Draft<T>;
    }
  } catch {
    // unreadable: fall through and remove it
  }
  store.removeItem(DRAFT_PREFIX + key);
  return null;
}

/** False if the browser refused (storage full or disabled): the form still works, it just isn't kept. */
export function writeDraft<T>(store: DraftStore, key: string, data: T, now = Date.now()): boolean {
  try {
    store.setItem(DRAFT_PREFIX + key, JSON.stringify({ v: 1, at: now, data } satisfies Draft<T>));
    return true;
  } catch {
    return false;
  }
}

export function removeDraft(store: DraftStore, key: string) {
  store.removeItem(DRAFT_PREFIX + key);
}

/** Stable JSON for "has this changed?" checks: object keys sorted, so key order never counts as a change. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_k, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}
