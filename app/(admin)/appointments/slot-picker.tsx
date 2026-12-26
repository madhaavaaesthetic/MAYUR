"use client";

import { useEffect, useState, useTransition } from "react";
import type { DayResult } from "@/lib/slots";
import { cn } from "@/lib/utils";
import { fetchAvailability } from "./actions";

export type SlotValue = { date: string; start: number; manual: boolean } | null;

const STATE_LABEL: Record<string, string> = { off: "Closed", full: "Full", holiday: "Holiday", staff_off: "On leave" };
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const fmt = (m: number) => `${((Math.floor(m / 60) + 11) % 12) + 1}:${String(m % 60).padStart(2, "0")} ${m < 720 ? "am" : "pm"}`;
const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function SlotPicker({
  branchId,
  from,
  days = 14,
  durationMinutes,
  staffId,
  roomId,
  excludeAppointmentId,
  value,
  onChange,
  canManual,
  freeConsultationWeekday = -1,
}: {
  branchId: string;
  from: string;
  days?: number;
  durationMinutes: number;
  staffId: string | null;
  roomId: string | null;
  excludeAppointmentId?: string;
  value: SlotValue;
  onChange: (v: SlotValue) => void;
  canManual: boolean;
  freeConsultationWeekday?: number;
}) {
  const [result, setResult] = useState<(DayResult & { date: string })[] | null>(null);
  const [selectedDate, setSelectedDate] = useState(value?.date ?? from);
  const [manual, setManual] = useState(value?.manual ?? false);
  const [loading, startLoading] = useTransition();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    startLoading(async () => {
      try {
        const r = await fetchAvailability({ branchId, from, days, durationMinutes, staffId, roomId, excludeAppointmentId });
        setResult(r.days);
      } catch {
        setFailed(true);
      }
    });
  }, [branchId, from, days, durationMinutes, staffId, roomId, excludeAppointmentId]);

  const day = result?.find((d) => d.date === selectedDate);
  // If the chosen slot disappears after a filter change, clear it.
  useEffect(() => {
    if (!value || value.manual || !result) return;
    const d = result.find((x) => x.date === value.date);
    if (!d?.slots.some((s) => s.start === value.start && s.status === "open")) onChange(null);
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={cn("flex flex-col gap-4", loading && "opacity-70")} aria-busy={loading}>
      {/* contain: inline-size keeps 14 day cards from widening the page; the strip scrolls instead. */}
      <div className="flex gap-2 overflow-x-auto pb-1 [contain:inline-size]" role="listbox" aria-label="Date">
        {(result ?? Array.from({ length: days }, () => null)).map((d, i) => {
          if (!d) return <div key={i} className="h-16 w-16 shrink-0 animate-pulse rounded-[var(--radius-control)] bg-surface-sunken" />;
          const dt = new Date(`${d.date}T12:00:00Z`);
          const unavailable = d.state !== "open";
          const selected = d.date === selectedDate;
          return (
            <button
              key={d.date}
              type="button"
              role="option"
              aria-selected={selected}
              onClick={() => setSelectedDate(d.date)}
              className={cn(
                "flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-[var(--radius-control)] border text-xs transition-colors",
                selected ? "border-primary bg-primary text-white" : "border-border bg-surface hover:border-accent",
                unavailable && !selected && "text-text-faint",
              )}
            >
              <span className="font-semibold">{WEEKDAY[dt.getUTCDay()]}</span>
              <span className="text-base font-semibold leading-tight">{dt.getUTCDate()}</span>
              <span className={cn("text-[10px] uppercase tracking-wide", !selected && d.state === "full" && "text-status-no-show")}>
                {unavailable ? STATE_LABEL[d.state] : dt.getUTCDay() === freeConsultationWeekday ? "Free consult" : ""}
              </span>
            </button>
          );
        })}
      </div>

      {failed && <p className="text-sm text-destructive">Couldn&apos;t load availability. Try again.</p>}

      {day && !manual && (
        <div>
          {day.state !== "open" && <p className="mb-2 text-sm text-text-muted">{day.label ?? STATE_LABEL[day.state]}.</p>}
          {day.slots.length > 0 && (
            <div className="flex flex-wrap gap-2" role="listbox" aria-label="Time">
              {day.slots.map((s) => {
                const selected = value?.date === day.date && value.start === s.start && !value.manual;
                return (
                  <button
                    key={s.start}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    disabled={s.status !== "open"}
                    onClick={() => onChange({ date: day.date, start: s.start, manual: false })}
                    title={s.status === "full" ? "Fully booked" : s.status === "past" ? "Too soon" : `${s.load} already booked`}
                    className={cn(
                      "h-9 rounded-full border px-3.5 text-[13px] font-semibold tabular-nums transition-colors",
                      selected
                        ? "border-primary bg-primary text-white"
                        : s.status === "open"
                          ? "border-border bg-surface hover:border-primary"
                          : "cursor-not-allowed border-transparent bg-surface-sunken text-text-faint line-through",
                    )}
                  >
                    {fmt(s.start)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {canManual && (
        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={manual}
              onChange={(e) => {
                setManual(e.target.checked);
                onChange(null);
              }}
              className="size-4 accent-[var(--color-primary)]"
            />
            Manual time (override availability)
          </label>
          {manual && (
            <input
              type="time"
              step={300}
              aria-label="Manual start time"
              defaultValue={value?.manual ? toHHMM(value.start) : ""}
              onChange={(e) => {
                const [h, m] = e.target.value.split(":").map(Number);
                if (Number.isFinite(h) && Number.isFinite(m)) onChange({ date: selectedDate, start: h! * 60 + m!, manual: true });
              }}
              className="h-9 rounded-[var(--radius-control)] border border-border bg-shell px-2"
            />
          )}
        </div>
      )}
    </div>
  );
}

export { fmt as formatSlotTime };
