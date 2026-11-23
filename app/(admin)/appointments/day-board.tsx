"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { minutesLabel } from "@/lib/time";
import { cn } from "@/lib/utils";
import { rescheduleAppointment } from "./actions";
import { ApptCard, lanes, MOVABLE, type Appt } from "./appt-card";

export type BoardRow = { id: string; name: string; sub: string; staffId: string | null; items: Appt[] };

type Props = {
  rows: BoardRow[];
  date: string;
  axisStart: number;
  span: number;
  opens: number;
  slotMinutes: number;
  breaks: { start: number; end: number }[];
  canEdit: boolean;
  canManual: boolean;
};

type Move = { start: number; end: number; rowId: string };
type Drag = { id: string; grabOffsetMin: number; duration: number; fromRow: string };

const LANE = 58;

/**
 * Day calendar (providers × time). Desktop drag-and-drop reschedule: drop on another time to move,
 * on another provider's row to reassign. The server re-checks the slot (same rules as the reschedule
 * dialog); people allowed to override get a "book anyway" prompt when the slot is full.
 */
export function DayBoard({ rows, date, axisStart, span, opens, slotMinutes, breaks, canEdit, canManual }: Props) {
  const [moves, setMoves] = useState<Record<string, Move>>({});
  const [hover, setHover] = useState<{ rowId: string; start: number; end: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const drag = useRef<Drag | null>(null);

  // Fresh server data (after the action's revalidate or a Realtime refresh) replaces optimistic moves.
  useEffect(() => setMoves({}), [rows]);

  // Today only: a "now" line, and open the board scrolled to the current hour (set after mount: no hydration mismatch).
  const boardRef = useRef<HTMLDivElement>(null);
  const [nowMin, setNowMin] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => {
      const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
      const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
      const today = `${get("year")}-${get("month")}-${get("day")}`;
      const m = Number(get("hour")) * 60 + Number(get("minute"));
      setNowMin(today === date && m >= axisStart && m <= axisStart + span ? m : null);
    };
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [date, axisStart, span]);
  useEffect(() => {
    const board = boardRef.current;
    const scroller = board?.parentElement;
    if (!board || !scroller || nowMin == null || scroller.scrollWidth <= scroller.clientWidth) return;
    const track = board.scrollWidth - 192;
    scroller.scrollLeft = Math.max(0, 192 + ((nowMin - 60 - axisStart) / span) * track - 192);
    // only on first placement of the line for this day
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowMin == null, date]);

  const pct = (m: number) => `${((m - axisStart) / span) * 100}%`;
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => axisStart + i * 60);

  const all = rows.flatMap((r) => r.items.map((a) => ({ a, rowId: r.id })));
  const placedRows = rows.map((row) => {
    const items = all
      .filter(({ a, rowId }) => (moves[a.id]?.rowId ?? rowId) === row.id)
      .map(({ a }) => (moves[a.id] ? { ...a, start: moves[a.id]!.start, end: moves[a.id]!.end } : a));
    return { row, ...lanes(items) };
  });

  // Takes the drag explicitly: onDrop clears drag.current before it computes the new start.
  function startFor(e: React.DragEvent<HTMLDivElement>, d: Drag) {
    const rect = e.currentTarget.getBoundingClientRect();
    const raw = axisStart + ((e.clientX - rect.left) / rect.width) * span - d.grabOffsetMin;
    const snapped = opens + Math.round((raw - opens) / slotMinutes) * slotMinutes;
    return Math.min(Math.max(snapped, axisStart), axisStart + span - d.duration);
  }

  function onDrop(e: React.DragEvent<HTMLDivElement>, row: BoardRow) {
    e.preventDefault();
    setHover(null);
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const appt = all.find((x) => x.a.id === d.id)?.a;
    if (!appt) return;
    const start = startFor(e, d);
    if (start === appt.start && row.id === d.fromRow) return;

    // Moving within a row keeps the current doctor (the Unassigned row also holds people no longer listed).
    const staffId = row.id === d.fromRow ? appt.staffId : row.staffId;
    const label = `${minutesLabel(start)} with ${row.staffId ? row.name : "no doctor"}`;
    setError(null);
    setMoves((m) => ({ ...m, [appt.id]: { start, end: start + d.duration, rowId: row.id } }));

    startTransition(async () => {
      const input = { appointmentId: appt.id, date, startMinutes: start, staffId, roomId: appt.roomId, manual: false };
      let res = await rescheduleAppointment(input);
      if (res.error && canManual && /isn't available/.test(res.error) && window.confirm(`${label} isn't an open slot. Book it there anyway (manual override)?`)) {
        res = await rescheduleAppointment({ ...input, manual: true });
      }
      if (res.error) {
        setMoves(({ [appt.id]: _drop, ...rest }) => rest);
        setError(`${appt.who}: ${res.error}`);
      }
    });
  }

  return (
    <>
      {error && (
        <div role="alert" className="mb-3 flex items-center justify-between gap-3 rounded-[var(--radius-control)] bg-status-no-show-tint px-4 py-2.5 text-sm text-status-no-show">
          {error}
          <button onClick={() => setError(null)} className="font-semibold hover:underline">
            Dismiss
          </button>
        </div>
      )}
      {/* 132px per hour keeps a 30-minute booking readable; narrower screens scroll sideways. */}
      <div ref={boardRef} className={cn(pending && "cursor-progress")} style={{ minWidth: 192 + (span / 60) * 132 }}>
        <div className="flex border-b border-border bg-surface-sunken text-[11px] font-semibold text-text-muted">
          <div className="w-48 shrink-0 px-4 py-2">Provider</div>
          <div className="relative h-8 flex-1">
            {hours.map((h, i) => (
              <span key={h} className={cn("absolute top-2 whitespace-nowrap", i === hours.length - 1 ? "-translate-x-full pr-1" : "-translate-x-1/2")} style={{ left: pct(h) }}>
                {minutesLabel(h).replace(":00", "")}
              </span>
            ))}
          </div>
        </div>
        {placedRows.map(({ row, placed, count }) => (
          <div key={row.id} className="flex border-b border-border last:border-b-0">
            <div className="w-48 shrink-0 border-r border-border px-4 py-3">
              <p className="truncate text-sm font-semibold text-text">{row.name}</p>
              <p className="truncate text-[11px] text-text-muted">{row.sub}</p>
            </div>
            <div
              className={cn("relative flex-1", hover?.rowId === row.id && "bg-primary-tint/40")}
              style={{ height: count * LANE + 10 }}
              onDragOver={(e) => {
                if (!drag.current) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                const start = startFor(e, drag.current);
                if (hover?.rowId !== row.id || hover.start !== start) setHover({ rowId: row.id, start, end: start + drag.current.duration });
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setHover((h) => (h?.rowId === row.id ? null : h));
              }}
              onDrop={(e) => onDrop(e, row)}
            >
              {hours.map((h) => (
                <span key={h} className="absolute inset-y-0 w-px bg-border/70" style={{ left: pct(h) }} aria-hidden />
              ))}
              {nowMin != null && (
                <span className="pointer-events-none absolute inset-y-0 z-[5] w-0.5 bg-destructive/70" style={{ left: pct(nowMin) }} aria-hidden />
              )}
              {breaks.map((b) => (
                <span
                  key={b.start}
                  className="absolute inset-y-0 bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,rgb(232_214_198/0.45)_6px,rgb(232_214_198/0.45)_12px)]"
                  style={{ left: pct(b.start), width: `calc(${pct(b.end)} - ${pct(b.start)})` }}
                  title="Break"
                  aria-hidden
                />
              ))}
              {hover?.rowId === row.id && (
                <span
                  className="pointer-events-none absolute inset-y-1 z-10 rounded-[8px] border-2 border-dashed border-peacock bg-peacock/10"
                  style={{ left: pct(hover.start), width: `calc(${pct(hover.end)} - ${pct(hover.start)})` }}
                  aria-hidden
                >
                  <span className="absolute -top-0.5 left-1 rounded bg-peacock px-1 text-[10px] font-bold text-white">{minutesLabel(hover.start)}</span>
                </span>
              )}
              {placed.map((a) => {
                const movable = canEdit && MOVABLE.has(a.status);
                return (
                  <ApptCard
                    key={a.id}
                    a={a}
                    draggable={movable}
                    onDragStart={
                      movable
                        ? (e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            const track = e.currentTarget.parentElement!.getBoundingClientRect();
                            drag.current = {
                              id: a.id,
                              grabOffsetMin: ((e.clientX - rect.left) / track.width) * span,
                              duration: a.end - a.start,
                              fromRow: row.id,
                            };
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", a.ref);
                          }
                        : undefined
                    }
                    onDragEnd={() => {
                      drag.current = null;
                      setHover(null);
                    }}
                    className={cn(movable && "cursor-grab active:cursor-grabbing", moves[a.id] && pending && "animate-pulse")}
                    style={{ position: "absolute", top: a.lane * LANE + 5, height: 52, left: pct(a.start), width: `calc(${pct(a.end)} - ${pct(a.start)} - 3px)` }}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {canEdit && <p className="px-4 py-2 text-[11px] text-text-faint">Drag a booking to another time or doctor to reschedule it. Checked-in and finished visits stay put.</p>}
    </>
  );
}
