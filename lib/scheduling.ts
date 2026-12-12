import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/types";
import { createClient } from "@/lib/supabase/server";

/** Any Supabase client: the signed-in user's (RLS) by default, or the admin client for server-to-server calls. */
export type Db = SupabaseClient<Database>;
const userDb = async (db?: Db) => db ?? (await createClient());
import { daySlots, type Booking, type DayResult, type DayRules } from "@/lib/slots";
import { addDays, timeToMinutes, weekdayOf, zonedParts, zonedToday, zonedToUtcIso } from "@/lib/time";

/** Statuses that occupy a slot. Drafts, cancellations and no-shows free it. */
export const BLOCKING_STATUSES = ["tentative", "scheduled", "confirmed", "checked_in", "engaged", "completed"] as const;

export type BookingSettings = { slotMinutes: number; slotCapacity: number; daysAhead: number; minNoticeMinutes: number; freeConsultationWeekday: number };

export async function getBookingSettings(db?: Db): Promise<BookingSettings> {
  const supabase = await userDb(db);
  const { data } = await supabase.from("settings").select("key, value").is("branch_id", null).like("key", "booking.%");
  const get = (k: string, d: number) => {
    const v = data?.find((s) => s.key === k)?.value;
    return typeof v === "number" ? v : d;
  };
  const { data: promo } = await supabase.from("settings").select("value").is("branch_id", null).eq("key", "promo.free_consultation_weekday").maybeSingle();
  return {
    slotMinutes: get("booking.slot_minutes", 30),
    slotCapacity: get("booking.slot_capacity", 2),
    daysAhead: get("booking.days_ahead", 21),
    minNoticeMinutes: get("booking.min_notice_minutes", 60),
    freeConsultationWeekday: typeof promo?.value === "number" ? promo.value : -1,
  };
}

export type Provider = { id: string; name: string; roleKey: string; specialization: string | null };

/** Doctors and therapists who work at a branch (home or extra), plus clinical super admins. */
export async function branchProviders(branchId: string, db?: Db): Promise<Provider[]> {
  const supabase = await userDb(db);
  const [{ data: staff }, { data: extra }] = await Promise.all([
    supabase
      .from("staff_profiles")
      .select("id, full_name, role_key, specialization, home_branch_id")
      .eq("is_active", true)
      .in("role_key", ["doctor", "therapist", "super_admin"])
      .order("full_name"),
    supabase.from("staff_branches").select("staff_id").eq("branch_id", branchId),
  ]);
  const extraIds = new Set((extra ?? []).map((e) => e.staff_id));
  return (staff ?? [])
    .filter((s) => s.home_branch_id === branchId || extraIds.has(s.id))
    .filter((s) => s.role_key !== "super_admin" || !!s.specialization)
    .map((s) => ({ id: s.id, name: s.full_name, roleKey: s.role_key, specialization: s.specialization }));
}

type BranchCalendar = {
  timezone: string;
  hours: Map<number, { closed: boolean; opens: number | null; closes: number | null }>;
  breaks: Map<number, { start: number; end: number }[]>;
  holidays: Map<string, string>;
};

async function branchCalendar(branchId: string, from: string, to: string, db?: Db): Promise<BranchCalendar> {
  const supabase = await userDb(db);
  const [{ data: branch }, { data: hours }, { data: breaks }, { data: holidays }] = await Promise.all([
    supabase.from("branches").select("timezone").eq("id", branchId).single(),
    supabase.from("working_hours").select("weekday, is_closed, opens_at, closes_at").eq("branch_id", branchId),
    supabase.from("working_hour_breaks").select("weekday, starts_at, ends_at").eq("branch_id", branchId),
    supabase.from("holidays").select("date, label").eq("branch_id", branchId).gte("date", from).lte("date", to),
  ]);
  const breakMap = new Map<number, { start: number; end: number }[]>();
  for (const b of breaks ?? []) {
    breakMap.set(b.weekday, [...(breakMap.get(b.weekday) ?? []), { start: timeToMinutes(b.starts_at), end: timeToMinutes(b.ends_at) }]);
  }
  return {
    timezone: branch?.timezone ?? "Asia/Kolkata",
    hours: new Map(
      (hours ?? []).map((h) => [
        h.weekday,
        { closed: h.is_closed, opens: h.opens_at ? timeToMinutes(h.opens_at) : null, closes: h.closes_at ? timeToMinutes(h.closes_at) : null },
      ]),
    ),
    breaks: breakMap,
    holidays: new Map((holidays ?? []).map((h) => [h.date, h.label])),
  };
}

export function rulesFor(cal: BranchCalendar, date: string): DayRules {
  const wd = weekdayOf(date);
  const h = cal.hours.get(wd);
  return {
    closed: h ? h.closed : true,
    opens: h?.opens ?? null,
    closes: h?.closes ?? null,
    breaks: cal.breaks.get(wd) ?? [],
    holiday: cal.holidays.get(date) ?? null,
  };
}

/** Bookings for [from, to] grouped by branch-local date. `excludeId` leaves out the appointment being rescheduled. */
async function bookingsByDay(branchId: string, cal: BranchCalendar, from: string, to: string, excludeId?: string, db?: Db, types?: string[]) {
  const supabase = await userDb(db);
  let q = supabase
    .from("appointments")
    .select("id, starts_at, ends_at, staff_id, room_id")
    .eq("branch_id", branchId)
    .in("status", [...BLOCKING_STATUSES])
    .gte("starts_at", zonedToUtcIso(from, 0, cal.timezone))
    .lt("starts_at", zonedToUtcIso(addDays(to, 1), 0, cal.timezone));
  if (excludeId) q = q.neq("id", excludeId);
  if (types?.length) q = q.in("type", types);
  const { data } = await q;
  const byDay = new Map<string, Booking[]>();
  for (const a of data ?? []) {
    const s = zonedParts(a.starts_at, cal.timezone);
    const e = zonedParts(a.ends_at, cal.timezone);
    const end = e.date === s.date ? e.minutes : 24 * 60;
    byDay.set(s.date, [...(byDay.get(s.date) ?? []), { start: s.minutes, end, staffId: a.staff_id, roomId: a.room_id }]);
  }
  return byDay;
}

/** The provider's appointments at other branches in [from, to], as "elsewhere" bookings by local date. */
async function busyElsewhere(staffId: string | null | undefined, branchId: string, cal: BranchCalendar, from: string, to: string, db?: Db) {
  const byDay = new Map<string, Booking[]>();
  if (!staffId) return byDay;
  const supabase = await userDb(db);
  const { data, error } = await supabase.rpc("staff_busy_elsewhere", {
    p_staff: staffId,
    p_branch: branchId,
    p_from: zonedToUtcIso(from, 0, cal.timezone),
    p_to: zonedToUtcIso(addDays(to, 1), 0, cal.timezone),
  });
  if (error) return byDay;
  for (const a of data ?? []) {
    const s = zonedParts(a.starts_at, cal.timezone);
    const e = zonedParts(a.ends_at, cal.timezone);
    const end = e.date === s.date ? e.minutes : 24 * 60;
    byDay.set(s.date, [...(byDay.get(s.date) ?? []), { start: s.minutes, end, staffId, elsewhere: true }]);
  }
  return byDay;
}

async function staffOffDates(staffId: string | null | undefined, from: string, to: string, db?: Db) {
  if (!staffId) return new Set<string>();
  const supabase = await userDb(db);
  const { data } = await supabase.from("staff_off_days").select("date").eq("staff_id", staffId).gte("date", from).lte("date", to);
  return new Set((data ?? []).map((d) => d.date));
}

export type AvailabilityInput = {
  branchId: string;
  from: string;
  days: number;
  durationMinutes: number;
  staffId?: string | null;
  roomId?: string | null;
  excludeAppointmentId?: string;
  /** Override the "no doctor chosen" cap (default: slot capacity × providers). */
  branchCapacity?: number;
  /** Only count these appointment types against capacity (default: all). */
  countTypes?: string[];
  /**
   * Staff booking at the desk: today's slots are open from the one in progress now (no minimum
   * notice; the patient may be standing at reception). Patients and the website keep the notice.
   */
  staffBooking?: boolean;
};

/** Slot results for each day in the range — drives the date strip (OFF/FULL) and the slot grid. */
export async function availability(input: AvailabilityInput, db?: Db): Promise<{ timezone: string; days: (DayResult & { date: string })[] }> {
  const to = addDays(input.from, Math.max(0, input.days - 1));
  const [settings, cal, providers] = await Promise.all([getBookingSettings(db), branchCalendar(input.branchId, input.from, to, db), branchProviders(input.branchId, db)]);
  const [bookings, off, away] = await Promise.all([
    bookingsByDay(input.branchId, cal, input.from, to, input.excludeAppointmentId, db, input.countTypes),
    staffOffDates(input.staffId, input.from, to, db),
    busyElsewhere(input.staffId, input.branchId, cal, input.from, to, db),
  ]);
  const today = zonedToday(cal.timezone);
  const nowMinutes = zonedParts(new Date(), cal.timezone).minutes;

  const days = Array.from({ length: input.days }, (_, i) => {
    const date = addDays(input.from, i);
    const result = daySlots(rulesFor(cal, date), [...(bookings.get(date) ?? []), ...(away.get(date) ?? [])], {
      slotMinutes: settings.slotMinutes,
      durationMinutes: input.durationMinutes,
      staffCapacity: settings.slotCapacity,
      branchCapacity: input.branchCapacity ?? settings.slotCapacity * Math.max(1, providers.length),
      staffId: input.staffId,
      roomId: input.roomId,
      staffOff: off.has(date),
      notBefore:
        date < today
          ? 24 * 60
          : date === today
            ? input.staffBooking
              ? nowMinutes - Math.max(5, settings.slotMinutes) + 1
              : nowMinutes + settings.minNoticeMinutes
            : undefined,
    });
    return { date, ...result };
  });
  return { timezone: cal.timezone, days };
}

export async function branchCalendarFor(branchId: string, date: string) {
  const cal = await branchCalendar(branchId, date, addDays(date, 6));
  return { timezone: cal.timezone, rules: (d: string) => rulesFor(cal, d) };
}
