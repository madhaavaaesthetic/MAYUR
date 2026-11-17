import { TZDate } from "@date-fns/tz";

/** Branch-local calendar date "YYYY-MM-DD" + minutes after local midnight → UTC ISO string. */
export function zonedToUtcIso(date: string, minutes: number, timeZone: string) {
  const [y, m, d] = date.split("-").map(Number);
  const local = new TZDate(y!, m! - 1, d!, Math.floor(minutes / 60), minutes % 60, timeZone);
  return new Date(local.getTime()).toISOString();
}

/** UTC instant → branch-local parts. */
export function zonedParts(iso: string | Date, timeZone: string) {
  const z = new TZDate(new Date(iso).getTime(), timeZone);
  const date = `${z.getFullYear()}-${String(z.getMonth() + 1).padStart(2, "0")}-${String(z.getDate()).padStart(2, "0")}`;
  return { date, minutes: z.getHours() * 60 + z.getMinutes(), weekday: z.getDay() };
}

/** Today's date in the branch's timezone. */
export const zonedToday = (timeZone: string, now: Date = new Date()) => zonedParts(now, timeZone).date;

/** "YYYY-MM-DD" ± n days (calendar arithmetic, timezone-free). */
export function addDays(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y!, m! - 1, d! + n));
  return t.toISOString().slice(0, 10);
}

/** Weekday (0 = Sunday) of a "YYYY-MM-DD" calendar date. */
export const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** 600 → "10:00 am" */
export function minutesLabel(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}

/** "13:30:00" | "13:30" → 810 */
export const timeToMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
