"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "@/components/ui/link";
import { Card } from "@/components/ui/card";
import { addDays, minutesLabel } from "@/lib/time";
import { cn } from "@/lib/utils";
import { rescheduleAppointment } from "./actions";
import { ApptCard, MOVABLE, type Appt } from "./appt-card";

/**
 * Week view. Drag a booking onto another day to move it there at the same time with the same doctor
 * and room; the server re-checks the slot like the reschedule dialog does. Past days don't take drops.
 */
export function WeekBoard({ appts, from, today, dayHref, canEdit, canManual }: { appts: Appt[]; from: string; today: string; dayHref: Record<string, string>; canEdit: boolean; canManual: boolean }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const [moves, setMoves] = useState<Record<string, string>>({});
  const [hover, setHover] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const drag = useRef<string | null>(null);
  useEffect(() => setMoves({}), [appts]);

  const onDrop = (day: string) => {
    setHover(null);
    const id = drag.current;
    drag.current = null;
    const a = appts.find((x) => x.id === id);
    if (!a || (moves[a.id] ?? a.date) === day || day < today) return;
    setError(null);
    setMoves((m) => ({ ...m, [a.id]: day }));
    startTransition(async () => {
      const input = { appointmentId: a.id, date: day, startMinutes: a.start, staffId: a.staffId, roomId: a.roomId, manual: false };
      let res = await rescheduleAppointment(input);
      const label = `${new Date(`${day}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })} at ${minutesLabel(a.start)}`;
      if (res.error && canManual && /isn't available/.test(res.error) && window.confirm(`${label} isn't an open slot. Book it there anyway (manual override)?`)) {
        res = await rescheduleAppointment({ ...input, manual: true });
      }
      if (res.error) {
        setMoves(({ [a.id]: _drop, ...rest }) => rest);
        setError(`${a.who}: ${res.error}`);
      }
    });
  };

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
      <Card className={cn("overflow-x-auto", pending && "cursor-progress")}>
        <div className="grid min-w-[900px] grid-cols-7 divide-x divide-border">
          {days.map((d) => {
            const items = appts.filter((a) => (moves[a.id] ?? a.date) === d).sort((a, b) => a.start - b.start);
            const dt = new Date(`${d}T12:00:00Z`);
            const past = d < today;
            return (
              <div
                key={d}
                className={cn("min-h-72 transition-colors", hover === d && "bg-primary-tint/50")}
                onDragOver={(e) => {
                  if (!drag.current || past) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (hover !== d) setHover(d);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setHover((h) => (h === d ? null : h));
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  onDrop(d);
                }}
              >
                <Link href={dayHref[d] ?? "#"} className={cn("block border-b border-border px-3 py-2 text-center text-sm hover:bg-shell", d === today && "bg-primary-tint font-semibold text-peacock-deep", past && "text-text-muted")}>
                  {dt.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" })} {dt.getUTCDate()}
                </Link>
                <div className="flex flex-col gap-1.5 p-2">
                  {items.map((a) => {
                    const movable = canEdit && MOVABLE.has(a.status);
                    return (
                      <ApptCard
                        key={a.id}
                        a={a}
                        draggable={movable}
                        onDragStart={
                          movable
                            ? (e) => {
                                drag.current = a.id;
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
                      />
                    );
                  })}
                  {items.length === 0 && <p className="py-4 text-center text-xs text-text-faint">—</p>}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
      {canEdit && <p className="px-1 py-2 text-[11px] text-text-faint">Drag a booking onto another day to move it there at the same time. Open a day to change the time or doctor.</p>}
    </>
  );
}
