/**
 * Light load test (M8). Usage: node scripts/load/load-test.mjs <base-url> [total=400] [concurrency=50]
 * Hits the public availability API (needs WEBSITE_API_KEY in .env.local) and the two login pages, read-only.
 * Reports latency percentiles and errors per endpoint. Keep volumes modest against production.
 */
import { readFileSync } from "node:fs";

for (const l of readFileSync(new URL("../../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
  const m = l.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const [base = "https://mayur.madhaav-aesthetic.workers.dev", totalArg = "400", concArg = "50"] = process.argv.slice(2);
const total = Number(totalArg);
const concurrency = Number(concArg);
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const clinics = ["berhampur", "thane", "bhiwadi"];
const targets = [
  { name: "availability API", weight: 6, make: (i) => ({ url: `${base}/api/public/v1/availability?clinic=${clinics[i % 3]}&date=${day(i % 7)}`, headers: { authorization: `Bearer ${process.env.WEBSITE_API_KEY}` } }) },
  { name: "staff login page", weight: 2, make: () => ({ url: `${base}/login`, headers: {} }) },
  { name: "portal login page", weight: 2, make: () => ({ url: `${base}/p/login`, headers: {} }) },
];
const bag = targets.flatMap((t) => Array(t.weight).fill(t));
const stats = new Map(targets.map((t) => [t.name, { ms: [], errors: 0, codes: {} }]));

let next = 0;
async function worker() {
  while (next < total) {
    const i = next++;
    const t = bag[i % bag.length];
    const { url, headers } = t.make(i);
    const s = stats.get(t.name);
    const t0 = performance.now();
    try {
      const res = await fetch(url, { headers, redirect: "manual" });
      await res.arrayBuffer();
      s.codes[res.status] = (s.codes[res.status] ?? 0) + 1;
      if (res.status >= 500) s.errors++;
    } catch {
      s.errors++;
    }
    s.ms.push(performance.now() - t0);
  }
}
const started = performance.now();
await Promise.all(Array.from({ length: concurrency }, worker));
const secs = (performance.now() - started) / 1000;
const pct = (a, p) => a.length ? a.sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor((p / 100) * a.length))].toFixed(0) : "-";
console.log(`${total} requests, concurrency ${concurrency}, ${secs.toFixed(1)} s, ${(total / secs).toFixed(1)} req/s`);
for (const [name, s] of stats) console.log(`${name.padEnd(18)} n=${String(s.ms.length).padEnd(4)} p50=${pct(s.ms, 50)}ms p95=${pct(s.ms, 95)}ms p99=${pct(s.ms, 99)}ms errors=${s.errors} codes=${JSON.stringify(s.codes)}`);
