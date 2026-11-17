// Writes db/types.ts from a Supabase MCP `generate_typescript_types` result file and re-applies the
// two hand patches the generator can't express:
//   1. invoices.balance_paise (generated column) is never null in the Row type.
//   2. appointments Insert `ref` is optional (assigned by trigger).
// Usage: node scripts/apply-generated-types.mjs <result-file>
import { readFileSync, writeFileSync } from "node:fs";

const raw = readFileSync(process.argv[2], "utf8");
let j = JSON.parse(raw);
if (Array.isArray(j)) j = JSON.parse(j[0].text);
const header = readFileSync("db/types.ts", "utf8").split("\n").slice(0, 3).join("\n");
let out = `${header}\n${j.types}`;

out = out.replace(/(\n      invoices: \{\n        Row: \{[\s\S]*?)balance_paise: number \| null/, "$1balance_paise: number");
out = out.replace(/(\n      appointments: \{\n        Row: \{[\s\S]*?\n        Insert: \{[\s\S]*?)\n          ref: string\n/, "$1\n          ref?: string\n");

writeFileSync("db/types.ts", out);
const ok = /balance_paise: number\n/.test(out) && /Insert: \{[\s\S]*?ref\?: string/.test(out);
console.log(ok ? "db/types.ts written (patches applied)" : "WARNING: a patch did not apply");
