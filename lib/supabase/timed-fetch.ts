/**
 * fetch for the server-side Supabase clients with a hard ceiling, so a stuck connection fails the
 * request in seconds instead of holding the page open. Callers' own abort signals still apply.
 */
export const SUPABASE_TIMEOUT_MS = 15_000;

export const timedFetch: typeof fetch = (input, init) => {
  const timeout = AbortSignal.timeout(SUPABASE_TIMEOUT_MS);
  const signal = init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  return fetch(input, { ...init, signal });
};
