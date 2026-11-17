// Runs every tests/*.test.mts file; exits non-zero if any reports a failure.
import { readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";

let failed = 0;
for (const file of readdirSync(new URL(".", import.meta.url)).filter((f) => f.endsWith(".test.mts")).sort()) {
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--import", "./tests/loader.mjs", `tests/${file}`], { encoding: "utf8" });
  const out = (r.stdout + r.stderr).trim();
  console.log(`▸ ${file}\n${out}\n`);
  if (r.status !== 0 || /\b[1-9]\d* failed\b/.test(out)) failed++;
}
process.exit(failed ? 1 : 0);
