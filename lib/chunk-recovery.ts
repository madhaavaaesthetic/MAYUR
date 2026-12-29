/**
 * Recovery from "Failed to fetch dynamically imported module" after a deploy.
 *
 * Script files under /_next/static/* are served straight from Cloudflare's asset store with
 * `Cache-Control: immutable` (vinext's _headers rule). For a moment during a deploy a browser can ask
 * for a file that has not reached that edge yet; the asset store then answers 404 *with that same
 * one-year cache header*, so the browser keeps the 404 and every reload fails again (seen live on
 * 29 Dec 2026: BAFidf6P.js cached as 404, 200 when fetched fresh).
 *
 * The fix is to download the failing script and the scripts it imports again with `cache: "reload"`,
 * which replaces the stored copies, and then reload the page. Because the failure can hit the app's
 * very first scripts, the recovery code cannot live in the app bundle: CHUNK_RECOVERY_SCRIPT is put
 * inline in <head> by app/layout.tsx and runs before any module. The React error screen calls into it.
 * It repairs and reloads at most twice a minute per tab, so a file that is really missing shows the
 * error screen instead of reloading forever.
 */

const CHUNK_ERROR_SRC = String.raw`Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|ChunkLoadError|Loading chunk [\w-]+ failed`;
const IMPORT_SRC = String.raw`(?:\bfrom\s*|\bimport\s*\(?\s*)["'](\.{1,2}\/[^"']+?\.(?:js|mjs|css))["']`;
const URL_SRC = String.raw`https?:\/\/[^\s"')]+?\.(?:js|mjs|css)`;

const chunkRe = new RegExp(CHUNK_ERROR_SRC, "i");

export function isChunkError(error: unknown): boolean {
  if (typeof error === "string") return chunkRe.test(error);
  const e = error as { message?: unknown; name?: unknown; payload?: { message?: unknown } } | null | undefined;
  return chunkRe.test([e?.name, e?.message, e?.payload?.message].map((x) => String(x ?? "")).join(" "));
}

/** Static and dynamic `./x.js` imports inside a built module, resolved against its URL. */
export function importsOf(code: string, base: string): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(new RegExp(IMPORT_SRC, "g"))) {
    try {
      out.push(new URL(m[1]!, base).href);
    } catch {
      /* not a URL */
    }
  }
  return out;
}

/** Inline <head> script: installs the listeners and window.__mayurRecover / window.__mayurRepair. */
export const CHUNK_RECOVERY_SCRIPT = `(function(){
var CHUNK=new RegExp(${JSON.stringify(CHUNK_ERROR_SRC)},"i"),IMP=${JSON.stringify(IMPORT_SRC)},URLS=${JSON.stringify(URL_SRC)},KEY="mayur:chunk-recovery",busy=false;
function text(e){if(!e)return"";if(typeof e==="string")return e;return[e.name,e.message,e.payload&&e.payload.message].filter(Boolean).join(" ")}
function same(u){return typeof u==="string"&&u.indexOf(location.origin)===0}
function urlsIn(t){return(t.match(new RegExp(URLS,"g"))||[]).filter(same)}
function importsOf(code,base){var out=[],re=new RegExp(IMP,"g"),m;while((m=re.exec(code))){try{out.push(new URL(m[1],base).href)}catch(_){}}return out}
async function refetch(start){var seen={},n=0,q=start.slice(),ok=true;while(q.length&&n<120){var batch=[];q.forEach(function(u){if(!seen[u]&&n<120){seen[u]=1;n++;batch.push(u)}});var next=[];await Promise.all(batch.map(async function(u){try{var r=await fetch(u,{cache:"reload",credentials:"same-origin"});if(!r.ok){ok=false;return}if(/\\.m?js$/.test(new URL(u).pathname))next.push.apply(next,importsOf(await r.text(),u))}catch(_){ok=false}}));q=next.filter(function(u){return!seen[u]&&same(u)})}return ok}
function pageScripts(){var l=[];document.querySelectorAll('script[type="module"][src],link[rel="modulepreload"][href]').forEach(function(el){var u=el.src||el.href;if(same(u))l.push(u)});return l}
async function repair(e){busy=true;var list=urlsIn(text(e)).concat(pageScripts());for(var i=0;i<4;i++){if(await refetch(list))break;await new Promise(function(r){setTimeout(r,1500*(i+1))})}location.reload()}
function recover(e){if(busy)return true;if(!CHUNK.test(text(e)))return false;try{var p=JSON.parse(sessionStorage.getItem(KEY)||"null")||{at:0,n:0};var rec=Date.now()-p.at<60000;if(rec&&p.n>=2)return false;sessionStorage.setItem(KEY,JSON.stringify({at:Date.now(),n:rec?p.n+1:1}))}catch(_){}repair(e);return true}
window.__mayurRecover=recover;window.__mayurRepair=function(e){if(!busy)repair(e)};
addEventListener("error",function(ev){var el=ev.target;if(el&&el!==window&&(el.tagName==="SCRIPT"||el.tagName==="LINK")){var u=el.src||el.href;if(same(u)&&u.indexOf("/_next/static/")>0)recover("Failed to fetch dynamically imported module: "+u);return}recover(ev.error||ev.message)},true);
addEventListener("unhandledrejection",function(ev){if(recover(ev.reason))ev.preventDefault()});
addEventListener("vite:preloadError",function(ev){if(recover("Failed to fetch dynamically imported module "+text(ev.payload)))ev.preventDefault()});
})();`;

type RecoveryWindow = Window & { __mayurRecover?: (e: unknown) => boolean; __mayurRepair?: (e?: unknown) => void };

/** Automatic repair + reload for a chunk error (rate-limited). Returns false when it decided not to reload. */
export function recoverFromChunkError(error: unknown): boolean {
  if (typeof window === "undefined" || !isChunkError(error)) return false;
  return (window as RecoveryWindow).__mayurRecover?.(error) ?? false;
}

/** Manual repair + reload (the error screen's Reload button); no rate limit. */
export function repairAndReload(error?: unknown): void {
  const w = window as RecoveryWindow;
  if (w.__mayurRepair) w.__mayurRepair(error);
  else window.location.reload();
}
