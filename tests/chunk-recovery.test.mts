import { CHUNK_RECOVERY_SCRIPT, importsOf, isChunkError } from "@/lib/chunk-recovery";

let pass = 0, fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log("FAIL", label, "\n  got ", JSON.stringify(got), "\n  want", JSON.stringify(want));
};

// The exact errors browsers report when a script file fails after a deploy.
eq("chrome", isChunkError(new TypeError("Failed to fetch dynamically imported module: https://mayur360.com/_next/static/chunks/wXsKAFBP.js")), true);
eq("safari", isChunkError(new TypeError("Importing a module script failed.")), true);
eq("firefox", isChunkError(new TypeError("error loading dynamically imported module: https://x/_next/static/chunks/a.js")), true);
eq("css preload", isChunkError(new Error("Unable to preload CSS for /_next/static/assets/a.css")), true);
eq("vite payload", isChunkError({ payload: { message: "Failed to fetch dynamically imported module: x" } }), true);
eq("plain string", isChunkError("Failed to fetch dynamically imported module"), true);
// Ordinary failures must not trigger a reload.
eq("render bug", isChunkError(new TypeError("Cannot read properties of undefined (reading 'name')")), false);
eq("network", isChunkError(new TypeError("Failed to fetch")), false);
eq("null", isChunkError(null), false);

// Imports inside a built chunk (minified vite output), resolved against the chunk's URL.
const base = "https://mayur360.com/_next/static/chunks/wXsKAFBP.js";
eq(
  "imports",
  importsOf('import{r as e}from"./CcyWYbDU.js";import{Ir as t,b as n}from"./DNgHocMz.js";const l=()=>import("./Lazy1.js");import"../assets/a.css";', base),
  ["https://mayur360.com/_next/static/chunks/CcyWYbDU.js", "https://mayur360.com/_next/static/chunks/DNgHocMz.js", "https://mayur360.com/_next/static/chunks/Lazy1.js", "https://mayur360.com/_next/static/assets/a.css"],
);
eq("no imports", importsOf("console.log(1)", base), []);

// The inline <head> script must be valid JavaScript and install its hooks without touching anything else.
{
  const listeners: string[] = [];
  const win: Record<string, unknown> = {};
  const fakeAdd = (type: string) => listeners.push(type);
  new Function("window", "addEventListener", "location", "sessionStorage", "document", "fetch", CHUNK_RECOVERY_SCRIPT)(win, fakeAdd, { origin: "https://mayur360.com" }, null, null, null);
  eq("script hooks", listeners.sort(), ["error", "unhandledrejection", "vite:preloadError"]);
  eq("script api", [typeof win.__mayurRecover, typeof win.__mayurRepair], ["function", "function"]);
  eq("ignores ordinary errors", (win.__mayurRecover as (e: unknown) => boolean)(new Error("Cannot read properties of undefined")), false);
}

console.log(`${pass} passed, ${fail} failed`);
