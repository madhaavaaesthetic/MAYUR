/**
 * Recovery from "Failed to fetch dynamically imported module" after a deploy.
 *
 * Script files under /_next/static/* are served straight from Cloudflare's asset store with
 * `Cache-Control: immutable` (vinext's _headers rule). For a moment during a deploy a browser can ask
 * for a file that is not there yet; the asset store then answers 404 *with that same one-year cache
 * header*, so the browser keeps the 404 and a plain reload keeps failing. The fix is to download the
 * failing script and the scripts it imports again with `cache: "reload"`, which replaces the stored
 * copies, and then reload the page. A session flag stops reload loops.
 */

const CHUNK_ERROR = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|ChunkLoadError|Loading chunk [\w-]+ failed/i;
const KEY = "mayur:chunk-recovery";
const MAX_FILES = 120;

export function isChunkError(error: unknown): boolean {
  const e = error as { message?: unknown; name?: unknown; payload?: unknown } | null | undefined;
  const text = [e?.name, e?.message, typeof error === "string" ? error : "", (e?.payload as { message?: unknown } | undefined)?.message].map((x) => String(x ?? "")).join(" ");
  return CHUNK_ERROR.test(text);
}

/** Script URLs named in the error message (the module the browser failed to load). */
function urlsIn(error: unknown): string[] {
  const e = error as { message?: unknown; payload?: { message?: unknown } } | null | undefined;
  const text = `${String(e?.message ?? error ?? "")} ${String(e?.payload?.message ?? "")}`;
  return [...text.matchAll(/https?:\/\/[^\s"')]+?\.(?:js|mjs|css)/g)].map((m) => m[0]).filter((u) => u.startsWith(window.location.origin));
}

/** Static and dynamic `./x.js` imports inside a built module, resolved against its URL. */
export function importsOf(code: string, base: string): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+?\.(?:js|mjs|css))["']/g)) {
    try {
      out.push(new URL(m[1]!, base).href);
    } catch {
      /* not a URL */
    }
  }
  return out;
}

/**
 * Downloads the given scripts and everything they import again, bypassing the browser cache.
 * Returns true when every file came back OK (the new version is fully reachable).
 */
async function refetch(start: string[]): Promise<boolean> {
  const seen = new Set<string>();
  let queue = [...new Set(start)];
  let allOk = true;
  while (queue.length && seen.size < MAX_FILES) {
    const batch = queue.filter((u) => !seen.has(u)).slice(0, MAX_FILES - seen.size);
    batch.forEach((u) => seen.add(u));
    const next: string[] = [];
    await Promise.all(
      batch.map(async (u) => {
        try {
          const res = await fetch(u, { cache: "reload", credentials: "same-origin" });
          if (!res.ok) return void (allOk = false);
          if (/\.m?js$/.test(new URL(u).pathname)) next.push(...importsOf(await res.text(), u));
        } catch {
          allOk = false;
        }
      }),
    );
    queue = next.filter((u) => !seen.has(u) && u.startsWith(window.location.origin));
  }
  return allOk;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Repairs the cached scripts (retrying for a few seconds while a deploy finishes) and reloads the page. */
export async function repairAndReload(error?: unknown): Promise<void> {
  const urls = error ? urlsIn(error) : [];
  // Also refresh the scripts the current page loaded, in case the broken file is one of their imports.
  for (const el of document.querySelectorAll<HTMLScriptElement | HTMLLinkElement>('script[type="module"][src], link[rel="modulepreload"][href]')) {
    const u = (el as HTMLScriptElement).src || (el as HTMLLinkElement).href;
    if (u && u.startsWith(window.location.origin)) urls.push(u);
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    if (await refetch(urls)) break;
    await wait(1500 * (attempt + 1)); // the deploy may still be reaching this edge
  }
  window.location.reload();
}

/**
 * Called automatically when a chunk fails to load. Repairs and reloads at most twice a minute per tab,
 * so a file that is really missing shows the error screen instead of reloading forever.
 * Returns false when it decided not to reload.
 */
export function recoverFromChunkError(error: unknown): boolean {
  if (typeof window === "undefined" || !isChunkError(error)) return false;
  try {
    const raw = sessionStorage.getItem(KEY);
    const prev = raw ? (JSON.parse(raw) as { at: number; n: number }) : { at: 0, n: 0 };
    const recent = Date.now() - prev.at < 60_000;
    if (recent && prev.n >= 2) return false;
    sessionStorage.setItem(KEY, JSON.stringify({ at: Date.now(), n: recent ? prev.n + 1 : 1 }));
  } catch {
    if ((window as { __mayurChunkTried?: boolean }).__mayurChunkTried) return false;
    (window as { __mayurChunkTried?: boolean }).__mayurChunkTried = true;
  }
  void repairAndReload(error);
  return true;
}
