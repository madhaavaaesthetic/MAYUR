/**
 * Package session planning (PRD §6.5). Pure and unit-tested (tests/packages.test.mts). Dates are
 * branch-local "YYYY-MM-DD" strings.
 *
 * - A package's session plan gives each session a gap in days from the previous one.
 * - Moving one session moves every LATER session that isn't booked or done by the same number of days,
 *   so the planned spacing is kept. Completed sessions never move; booked sessions keep their
 *   appointment (staff move those explicitly).
 */

import { addDays } from "@/lib/time";

export type PlanStep = { seq: number; name: string; gapDays: number };
export type SessionStatus = "pending" | "scheduled" | "completed" | "missed" | "cancelled";
export type PlannedSession = { seq: number; plannedDate: string | null; status: SessionStatus };

/** Planned date for each session from the start date and the gaps (session 1 = start date). */
export function planSessions(startDate: string, steps: PlanStep[]): { seq: number; name: string; plannedDate: string }[] {
  const ordered = [...steps].sort((a, b) => a.seq - b.seq);
  let date = startDate;
  return ordered.map((s, i) => {
    if (i > 0) date = addDays(date, Math.max(0, s.gapDays));
    return { seq: s.seq, name: s.name, plannedDate: date };
  });
}

/** Default plan when a package has no session plan: N sessions, `gapDays` apart. */
export function defaultSteps(totalSessions: number, gapDays = 0): PlanStep[] {
  return Array.from({ length: totalSessions }, (_, i) => ({ seq: i + 1, name: `Session ${i + 1}`, gapDays: i === 0 ? 0 : gapDays }));
}

function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/**
 * New planned dates after moving session `seq` to `newDate`. Returns only the sessions whose date
 * changes. Throws if the session can't be moved (done, or booked — reschedule its appointment).
 */
export function reschedulePlan(sessions: PlannedSession[], seq: number, newDate: string): { seq: number; plannedDate: string }[] {
  const target = sessions.find((s) => s.seq === seq);
  if (!target) throw new Error("Session not found");
  if (target.status === "completed") throw new Error("A completed session can't be moved");
  if (target.status === "scheduled") throw new Error("This session is booked; reschedule its appointment instead");
  const base = target.plannedDate ?? newDate;
  const delta = daysBetween(base, newDate);
  const changes = [{ seq, plannedDate: newDate }];
  if (delta === 0 && target.plannedDate) return target.plannedDate === newDate ? [] : changes;
  for (const s of sessions) {
    if (s.seq <= seq || s.plannedDate === null) continue;
    if (s.status !== "pending" && s.status !== "missed") continue;
    changes.push({ seq: s.seq, plannedDate: addDays(s.plannedDate, delta) });
  }
  return changes;
}

/** Progress summary for the patient profile / portal. */
export function packageProgress(sessions: { status: SessionStatus }[]) {
  const done = sessions.filter((s) => s.status === "completed").length;
  const total = sessions.filter((s) => s.status !== "cancelled").length;
  return { done, total, remaining: Math.max(0, total - done), percent: total ? Math.round((done / total) * 100) : 0 };
}
