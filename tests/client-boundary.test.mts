// Guard: server modules must not import plain functions/constants from "use client" files
// (on the server they are client references, not values: calling one crashes the page).
import fs from "fs";
import path from "path";
import { execSync } from "child_process";

const files = execSync('git ls-files "app/*.ts" "app/*.tsx" "components/*.ts" "components/*.tsx" "lib/*.ts" "lib/*.tsx" "config/*.ts"', { encoding: "utf8" }).trim().split("\n");
const isClient = (f) => /^\s*["']use client["']/.test(fs.readFileSync(f, "utf8"));
const resolve = (from, spec) => {
  let base;
  if (spec.startsWith("@/")) base = spec.slice(2);
  else if (spec.startsWith(".")) base = path.posix.join(path.posix.dirname(from), spec);
  else return null;
  for (const ext of ["", ".ts", ".tsx", "/index.ts", "/index.tsx"]) if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) return base + ext;
  return null;
};
const hits = [];
for (const f of files) {
  if (isClient(f)) continue;
  const src = fs.readFileSync(f, "utf8");
  for (const m of src.matchAll(/import\s+(type\s+)?\{([^}]+)\}\s+from\s+["']([^"']+)["']/g)) {
    if (m[1]) continue;
    const target = resolve(f, m[3]);
    if (!target || !isClient(target)) continue;
    const names = m[2].split(",").map((x) => x.trim()).filter((x) => x && !x.startsWith("type "));
    const bad = names.map((n) => n.split(/\s+as\s+/)[0]).filter((n) => /^[a-z_]|^[A-Z][A-Z0-9_]+$/.test(n));
    if (bad.length) hits.push(`${f} <- ${target}: ${bad.join(", ")}`);
  }
}
for (const h of hits) console.log("FAIL", h);
console.log(`${hits.length ? 0 : 1} passed, ${hits.length} failed`);
