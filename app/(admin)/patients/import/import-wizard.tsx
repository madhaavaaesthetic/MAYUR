"use client";

import Link from "@/components/ui/link";
import { useMemo, useState, useTransition } from "react";
import { Upload } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Select } from "@/components/ui/form";
import { parseCsv } from "@/lib/csv";
import { formatPhone } from "@/lib/utils";
import { importPatients, type ImportResult } from "./actions";
import { cleanRow, IMPORT_FIELDS, mapHeaders, type ImportField, type ImportRow } from "./mapping";

const FIELD_LABELS: Record<ImportField, string> = {
  full_name: "Name",
  phone: "Mobile",
  email: "Email",
  gender: "Gender",
  date_of_birth: "Date of birth",
  profession: "Profession",
  source: "Source",
  referred_by: "Referred by",
  address_line: "Address",
  city: "City",
  postal_code: "PIN",
  tags: "Tags",
  notes: "Notes",
};

type Parsed = { headers: string[]; mapping: (ImportField | null)[]; rows: { row: ImportRow; problems: string[] }[] };

export function ImportWizard({ branches, defaultBranchId }: { branches: { id: string; label: string }[]; defaultBranchId: string }) {
  const [fileName, setFileName] = useState("");
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [fileError, setFileError] = useState("");
  const [branchId, setBranchId] = useState(defaultBranchId);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, startTransition] = useTransition();

  async function onFile(file: File) {
    setResult(null);
    setFileError("");
    setFileName(file.name);
    if (file.size > 5 * 1024 * 1024) return setFileError("File is larger than 5 MB. Split it into smaller files.");
    const table = parseCsv(await file.text());
    if (table.length < 2) return setFileError("The file needs a header row and at least one patient.");
    const headers = table[0]!;
    const mapping = mapHeaders(headers);
    if (!mapping.includes("full_name") || !mapping.includes("phone")) {
      return setFileError("Couldn't find the Name and Mobile columns. Download the template to see the expected headers.");
    }
    const rows = table.slice(1).map((cells) => {
      const raw: ImportRow = {};
      mapping.forEach((field, i) => {
        if (field) raw[field] = cells[i] ?? "";
      });
      return cleanRow(raw);
    });
    setParsed({ headers, mapping, rows });
  }

  const stats = useMemo(() => {
    if (!parsed) return null;
    const ok = parsed.rows.filter((r) => r.problems.length === 0);
    return { ok: ok.length, bad: parsed.rows.length - ok.length };
  }, [parsed]);

  function runImport() {
    if (!parsed) return;
    const valid = parsed.rows.filter((r) => r.problems.length === 0).map((r) => r.row);
    startTransition(async () => setResult(await importPatients(branchId, valid)));
  }

  if (result && !result.error) {
    return (
      <Card className="p-6">
        <FormMessage tone="success">
          Imported {result.imported} patient{result.imported === 1 ? "" : "s"}. Each received a patient number.
        </FormMessage>
        <ul className="mt-4 flex flex-col gap-1 text-sm text-text-muted">
          {!!result.alreadyRegistered?.length && <li>{result.alreadyRegistered.length} skipped: mobile number already registered in MAYUR.</li>}
          {!!result.duplicatesInFile && <li>{result.duplicatesInFile} skipped: same mobile appears earlier in the file.</li>}
          {!!result.invalid && <li>{result.invalid} skipped: failed validation.</li>}
          {!!result.failedBatches && <li className="text-destructive">{result.failedBatches} batch(es) failed to save. Re-run the import; saved rows will be skipped.</li>}
        </ul>
        {!!result.alreadyRegistered?.length && (
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer font-semibold">Already registered ({result.alreadyRegistered.length})</summary>
            <ul className="mt-2 grid gap-1 text-text-muted">
              {result.alreadyRegistered.slice(0, 100).map((p) => (
                <li key={p.phone}>
                  {formatPhone(p.phone)} → {p.name} ({p.code})
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="mt-6 flex gap-3">
          <Link href="/patients" className={buttonClass()}>
            View patients
          </Link>
          <button type="button" className={buttonClass("secondary")} onClick={() => (setParsed(null), setResult(null), setFileName(""))}>
            Import another file
          </button>
        </div>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="p-5 md:p-6">
        <div className="grid gap-5 md:grid-cols-[1fr_280px]">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border-2 border-dashed border-border bg-shell px-6 py-10 text-center hover:border-accent">
            <Upload className="size-6 text-text-muted" aria-hidden />
            <span className="font-semibold text-text">{fileName || "Choose a CSV file"}</span>
            <span className="text-xs text-text-muted">Excel: File → Save As → CSV (UTF-8). Max 5,000 rows.</span>
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
          </label>
          <div className="flex flex-col gap-4">
            <Field label="Register at branch" htmlFor="import-branch" hint="Sets the patient number prefix.">
              <Select id="import-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </Select>
            </Field>
            <a href="/patients/import/template" className={buttonClass("secondary", "sm", "self-start")}>
              Download template
            </a>
          </div>
        </div>
        {fileError && (
          <div className="mt-4">
            <FormMessage>{fileError}</FormMessage>
          </div>
        )}
        {result?.error && (
          <div className="mt-4">
            <FormMessage>{result.error}</FormMessage>
          </div>
        )}
      </Card>

      {parsed && stats && (
        <Card>
          <CardHeader
            title="Check before importing"
            eyebrow={`${parsed.rows.length} rows`}
            actions={
              <div className="flex items-center gap-2">
                <Badge tone="success">{stats.ok} ready</Badge>
                {stats.bad > 0 && <Badge tone="danger">{stats.bad} with problems</Badge>}
              </div>
            }
          />
          <div className="flex flex-wrap gap-2 border-b border-border px-5 py-3 text-xs">
            {parsed.headers.map((h, i) => (
              <span key={i} className={parsed.mapping[i] ? "text-text" : "text-text-faint line-through"} title={parsed.mapping[i] ? "" : "Not imported"}>
                {h} {parsed.mapping[i] && <>→ {FIELD_LABELS[parsed.mapping[i]!]}</>}
              </span>
            ))}
          </div>
          <div className="max-h-[480px] overflow-auto">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-surface-sunken text-left">
                <tr className="eyebrow !text-[11px]">
                  <th className="px-4 py-2.5">#</th>
                  <th className="px-4 py-2.5">Name</th>
                  <th className="px-4 py-2.5">Mobile</th>
                  <th className="px-4 py-2.5">Gender / DOB</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {parsed.rows.slice(0, 500).map(({ row, problems }, i) => (
                  <tr key={i} className={problems.length ? "bg-status-no-show-tint/40" : ""}>
                    <td className="px-4 py-2 text-text-faint">{i + 2}</td>
                    <td className="px-4 py-2 font-semibold">{row.full_name || "—"}</td>
                    <td className="px-4 py-2 tabular-nums">{row.phone?.startsWith("+") ? formatPhone(row.phone) : row.phone || "—"}</td>
                    <td className="px-4 py-2 text-text-muted">{[row.gender, row.date_of_birth].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="px-4 py-2">{problems.length ? <span className="text-destructive">{problems.join("; ")}</span> : <span className="text-status-completed">Ready</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {parsed.rows.length > 500 && <p className="px-5 py-3 text-xs text-text-muted">Showing the first 500 rows; all {parsed.rows.length} are checked.</p>}
          </div>
          <div className="flex items-center justify-between gap-4 border-t border-border p-4">
            <p className="text-xs text-text-muted">Rows with problems are skipped. Fix them in the file and import again; already-imported mobiles are skipped automatically.</p>
            <Button onClick={runImport} pending={pending} disabled={stats.ok === 0}>
              {pending ? "Importing…" : `Import ${stats.ok} patient${stats.ok === 1 ? "" : "s"}`}
            </Button>
          </div>
        </Card>
      )}

      <p className="text-xs text-text-muted">
        Recognised columns: {Object.entries(FIELD_LABELS).map(([k, v]) => `${v} (${(IMPORT_FIELDS[k as ImportField] as readonly string[])[0]})`).join(", ")}.
      </p>
    </div>
  );
}
