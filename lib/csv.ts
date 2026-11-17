/** Minimal RFC 4180 CSV reader/writer (quotes, escaped quotes, CRLF, BOM). Used for patient import/export. */

export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

/**
 * Spreadsheet apps execute cells starting with = + - @ as formulas (CSV injection).
 * Prefix those with an apostrophe so exported data is shown as text.
 */
function safeCell(value: unknown) {
  const s = value == null ? "" : String(value);
  const guarded = /^[=+\-@\t\r]/.test(s) && !/^[+-]?\d[\d\s.]*$/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

export function toCsv(rows: unknown[][]) {
  return "﻿" + rows.map((r) => r.map(safeCell).join(",")).join("\r\n") + "\r\n";
}
