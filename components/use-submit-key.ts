"use client";

import { useMemo, useRef } from "react";

function newKey() {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
  }
}

/**
 * One key per form submission, sent with the create action (`submitKey`) so the server saves it once even if
 * the request arrives twice (see lib/once.ts). The same key is sent again on a retry until `renew()` is called
 * after a successful save on a form that stays open for the next entry.
 */
export function useSubmitKey() {
  const ref = useRef<string | null>(null);
  return useMemo(
    () => ({
      get: () => (ref.current ??= newKey()),
      renew: () => {
        ref.current = null;
      },
    }),
    [],
  );
}
