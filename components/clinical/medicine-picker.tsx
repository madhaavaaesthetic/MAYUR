"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Pill } from "lucide-react";
import { Input } from "@/components/ui/form";
import { cn } from "@/lib/utils";

export type MedicineOption = { id: string; name: string; strength: string | null; generic: string | null; unit: string };

const DEBOUNCE_MS = 200;
const MAX_SHOWN = 8;
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Medicine name field with suggestions from the clinic's pharmacy list. Search is debounced; every word
 * typed must appear in the brand or generic name. A medicine the clinic doesn't stock can still be
 * written: typing is never restricted, and the list offers to keep the name exactly as typed.
 */
export function MedicinePicker({
  value,
  onChange,
  onPick,
  medicines,
  disabled,
}: {
  value: string;
  onChange: (text: string) => void;
  onPick: (m: MedicineOption) => void;
  medicines: MedicineOption[];
  disabled?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const matches = useMemo(() => {
    const words = norm(query).split(" ").filter(Boolean);
    if (!words.length) return [];
    return medicines
      .filter((m) => {
        const hay = norm(`${m.name} ${m.generic ?? ""} ${m.strength ?? ""}`);
        return words.every((w) => hay.includes(w));
      })
      .sort((a, b) => Number(!norm(a.name).startsWith(words[0]!)) - Number(!norm(b.name).startsWith(words[0]!)) || a.name.localeCompare(b.name))
      .slice(0, MAX_SHOWN);
  }, [query, medicines]);

  const typed = value.trim();
  const exact = matches.some((m) => norm(m.name) === norm(typed));
  // Rows: the stock matches, then "keep as typed" when the name isn't one of them.
  const rows = [...matches.map((m) => ({ kind: "med" as const, m })), ...(typed && !exact ? [{ kind: "typed" as const, m: null }] : [])];

  const change = (text: string) => {
    onChange(text);
    setOpen(true);
    setActive(0);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setQuery(text), DEBOUNCE_MS);
  };
  const choose = (i: number) => {
    const row = rows[i];
    if (row?.kind === "med") onPick(row.m);
    setOpen(false);
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open || !rows.length) return;
    if (e.key === "ArrowDown") (e.preventDefault(), setActive((i) => Math.min(i + 1, rows.length - 1)));
    else if (e.key === "ArrowUp") (e.preventDefault(), setActive((i) => Math.max(i - 1, 0)));
    else if (e.key === "Enter") (e.preventDefault(), choose(Math.min(active, rows.length - 1)));
    else if (e.key === "Escape") setOpen(false);
  };

  const showList = open && !disabled && typed.length > 0 && query.trim().length > 0 && rows.length > 0;

  return (
    <div className="relative">
      <Input
        aria-label="Medicine"
        placeholder="Medicine (type to search)"
        value={value}
        onChange={(e) => change(e.target.value)}
        onKeyDown={onKeyDown}
        onFocus={() => value && setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        disabled={disabled}
        autoComplete="off"
        role="combobox"
        aria-expanded={showList}
        aria-autocomplete="list"
      />
      {showList && (
        <ul role="listbox" className="absolute left-0 z-20 mt-1 max-h-80 w-max min-w-full max-w-[min(32rem,calc(100vw-2.5rem))] overflow-auto rounded-[var(--radius-control)] border border-border bg-surface shadow-[var(--shadow-pop)]">
          {rows.map((row, i) => (
            <li key={row.kind === "med" ? row.m.id : "typed"} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(i)}
                className={cn("flex w-full items-start gap-2 px-3 py-2 text-left text-sm hover:bg-shell", i === active && "bg-shell")}
              >
                {row.kind === "med" ? (
                  <>
                    <Pill className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0">
                      <span className="block break-words font-semibold text-text">
                        {row.m.name}
                        {row.m.strength ? ` ${row.m.strength}` : ""}
                      </span>
                      <span className="block break-words text-xs text-text-muted">{[row.m.generic, row.m.unit].filter(Boolean).join(" · ")}</span>
                    </span>
                  </>
                ) : (
                  <span className="text-text-muted">
                    Use <span className="font-semibold text-text">&ldquo;{typed}&rdquo;</span> as typed (not in the clinic&apos;s list)
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
