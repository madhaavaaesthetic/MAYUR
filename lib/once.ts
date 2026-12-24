import "server-only";
import { redirect } from "next/navigation";
import type { Json } from "@/db/types";
import { stableJson } from "@/lib/draft-store";
import { createClient } from "@/lib/supabase/server";
import { isFailure, redirectTarget } from "@/lib/once-shared";

/** Shown when the same save is still running elsewhere after waiting for it. */
export const STILL_SAVING = "This is already being saved. Wait a few seconds, then refresh the page to see it.";

const WAIT_MS = 25_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

type Claim = { state: "new" | "pending" | "done"; key: string; result?: unknown };

/**
 * Runs a create action once, even if the request arrives twice (a second click while a slow save runs,
 * the browser re-sending, the same form in two tabs).
 *
 * `submitKey` comes from the form (one per form, renewed after each success): a repeat with the same key and
 * the same content gets the first result back. Without a key, the same content from the same person is
 * still caught while the first save is running or just finished. A failed save is forgotten so it can be
 * tried again; a redirect is remembered and repeated.
 *
 * If the protection itself is unavailable the action still runs: it never blocks the work.
 */
export async function once<T>(scope: string, submitKey: string | null | undefined, input: unknown, run: () => Promise<T>): Promise<T | { error: string }> {
  const supabase = await createClient();
  const fingerprint = await sha256(`${scope}\n${stableJson(input ?? null)}`);
  const key = submitKey ? await sha256(`${scope}\n${submitKey}\n${fingerprint}`) : crypto.randomUUID();

  const claim = async (): Promise<Claim | null> => {
    const { data, error } = await supabase.rpc("claim_submission", { p_key: key, p_scope: scope, p_fingerprint: fingerprint });
    return error || !data ? null : (data as unknown as Claim);
  };

  let c = await claim();
  const deadline = Date.now() + WAIT_MS;
  while (c?.state === "pending" && Date.now() < deadline) {
    await sleep(1000);
    c = await claim();
  }
  if (!c) return run();
  if (c.state === "pending") return { error: STILL_SAVING };
  if (c.state === "done") {
    const target = (c.result as { __redirect?: unknown } | null)?.__redirect;
    if (typeof target === "string") redirect(target);
    return c.result as T;
  }

  const ours = c.key;
  try {
    const result = await run();
    if (isFailure(result)) await supabase.rpc("release_submission", { p_key: ours });
    else await supabase.rpc("finish_submission", { p_key: ours, p_result: (result ?? null) as Json });
    return result;
  } catch (e) {
    const target = redirectTarget(e);
    if (target) await supabase.rpc("finish_submission", { p_key: ours, p_result: { __redirect: target } });
    else await supabase.rpc("release_submission", { p_key: ours });
    throw e;
  }
}
