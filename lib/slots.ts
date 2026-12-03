/**
 * Slot engine: pure functions, all times are minutes after branch-local midnight.
 *
 * Rules (docs/IMPLEMENTATION.md §16):
 *  - A slot must start inside an open session (never during a break) and end by closing time.
 *  - Short appointments must fit inside one session; procedures longer than LONG_PROCEDURE_MINUTES
 *    may run through a break (surgical teams don't stop for the front-desk lunch break).
 *  - Overlap is a soft limit: up to `staffCapacity` bookings per provider, 1 per room,
 *    `branchCapacity` when no provider is chosen. Staff with appointments.manual_slot can override in the UI.
 */

export const LONG_PROCEDURE_MINUTES = 120;

export type Interval = { start: number; end: number };

export type DayRules = {
  closed: boolean;
  opens: number | null;
  closes: number | null;
  breaks: Interval[];
  holiday?: string | null;
};

/** `elsewhere`: the provider is busy at another branch then, so they can't take anything here (no capacity). */
export type Booking = Interval & { staffId?: string | null; roomId?: string | null; elsewhere?: boolean };

export type SlotQuery = {
  slotMinutes: number;
  durationMinutes: number;
  staffCapacity: number;
  branchCapacity: number;
  staffId?: string | null;
  roomId?: string | null;
  staffOff?: boolean;
  /** Earliest bookable start (e.g. now + minimum notice on today); earlier slots come back as "past". */
  notBefore?: number;
};

export type SlotStatus = "open" | "full" | "past";
export type Slot = Interval & { status: SlotStatus; load: number };
export type DayState = "open" | "full" | "off" | "holiday" | "staff_off";
export type DayResult = { state: DayState; label?: string; slots: Slot[] };

export const overlaps = (a: Interval, b: Interval) => a.start < b.end && b.start < a.end;

export function daySlots(rules: DayRules, bookings: Booking[], q: SlotQuery): DayResult {
  if (rules.holiday) return { state: "holiday", label: rules.holiday, slots: [] };
  if (rules.closed || rules.opens == null || rules.closes == null || rules.closes <= rules.opens) {
    return { state: "off", label: "Closed", slots: [] };
  }
  if (q.staffOff) return { state: "staff_off", label: "On leave", slots: [] };

  const step = Math.max(5, q.slotMinutes);
  const duration = Math.max(1, q.durationMinutes);
  const mayCrossBreak = duration > LONG_PROCEDURE_MINUTES;
  const slots: Slot[] = [];

  for (let start = rules.opens; start + duration <= rules.closes; start += step) {
    const slot = { start, end: start + duration };
    const startsInBreak = rules.breaks.some((b) => start >= b.start && start < b.end);
    if (startsInBreak) continue;
    if (!mayCrossBreak && rules.breaks.some((b) => overlaps(slot, b))) continue;

    const all = bookings.filter((b) => overlaps(slot, b));
    const away = !!q.staffId && all.some((b) => b.elsewhere && b.staffId === q.staffId);
    const clashing = all.filter((b) => !b.elsewhere);
    const staffLoad = q.staffId ? clashing.filter((b) => b.staffId === q.staffId).length : 0;
    const roomLoad = q.roomId ? clashing.filter((b) => b.roomId === q.roomId).length : 0;
    const load = q.staffId ? staffLoad : clashing.length;
    const full = q.staffId ? staffLoad >= q.staffCapacity : clashing.length >= q.branchCapacity;

    let status: SlotStatus = full || away || roomLoad >= 1 ? "full" : "open";
    if (q.notBefore != null && start < q.notBefore) status = "past";
    slots.push({ ...slot, status, load });
  }

  const bookable = slots.filter((s) => s.status !== "past");
  if (bookable.length === 0) {
    return { state: "full", label: slots.length ? "No time left today" : "No window long enough", slots };
  }
  return bookable.some((s) => s.status === "open") ? { state: "open", slots } : { state: "full", label: "Fully booked", slots };
}
