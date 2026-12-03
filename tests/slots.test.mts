import { daySlots, type DayRules } from "@/lib/slots";
import { addDays, minutesLabel, weekdayOf, zonedParts, zonedToUtcIso, zonedToday } from "@/lib/time";

let pass = 0, fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log("FAIL", label, "\n  got ", JSON.stringify(got), "\n  want", JSON.stringify(want));
};
const t = (h: number, m = 0) => h * 60 + m;
const madhaav: DayRules = { closed: false, opens: t(10), closes: t(20), breaks: [{ start: t(13), end: t(16) }] };
const base = { slotMinutes: 30, staffCapacity: 2, branchCapacity: 2 };
const starts = (r: ReturnType<typeof daySlots>, status?: string) => r.slots.filter((s) => !status || s.status === status).map((s) => minutesLabel(s.start));

// 30-min consultation: 10:00–12:30 morning, 16:00–19:30 evening = 14 slots (matches the website's SLOT_TIMES)
const consult = daySlots(madhaav, [], { ...base, durationMinutes: 30 });
eq("30-min slot count", consult.slots.length, 14);
eq("first/last morning", [starts(consult)[0], starts(consult)[5]], ["10:00 am", "12:30 pm"]);
eq("evening starts at 4", starts(consult)[6], "4:00 pm");
eq("last slot", starts(consult).at(-1), "7:30 pm");

// 60-min PRP can't straddle lunch: 12:30 start would end 13:30 → excluded
const prp = daySlots(madhaav, [], { ...base, durationMinutes: 60 });
eq("60-min skips 12:30 and 7:30", [starts(prp).includes("12:30 pm"), starts(prp).includes("7:30 pm"), starts(prp).includes("12:00 pm")], [false, false, true]);

// 8-hour transplant may run through lunch, must start ≤ 12:00 to end by 20:00, never start in the break
const ht = daySlots(madhaav, [], { ...base, durationMinutes: 480 });
eq("transplant starts", starts(ht), ["10:00 am", "10:30 am", "11:00 am", "11:30 am", "12:00 pm"]);

// 2-hour exactly is NOT long → must fit a session
eq("120-min fits sessions only", starts(daySlots(madhaav, [], { ...base, durationMinutes: 120 })), ["10:00 am", "10:30 am", "11:00 am", "4:00 pm", "4:30 pm", "5:00 pm", "5:30 pm", "6:00 pm"]);

// Capacity: doctor has 2 overlapping at 10:00 → full; third doctor unaffected
const busy = [
  { start: t(10), end: t(10, 30), staffId: "doc" },
  { start: t(10), end: t(10, 30), staffId: "doc" },
];
const doc = daySlots(madhaav, busy, { ...base, durationMinutes: 30, staffId: "doc" });
eq("doctor 10:00 full, 10:30 open", [doc.slots[0]!.status, doc.slots[1]!.status], ["full", "open"]);
eq("other doctor open", daySlots(madhaav, busy, { ...base, durationMinutes: 30, staffId: "other" }).slots[0]!.status, "open");

// Booked at another branch at 10:00 → no capacity left here, whatever the slot capacity; others unaffected
const away = [{ start: t(10), end: t(10, 30), staffId: "doc", elsewhere: true }];
const docAway = daySlots(madhaav, away, { ...base, durationMinutes: 30, staffId: "doc" });
eq("doctor away 10:00 full, 10:30 open", [docAway.slots[0]!.status, docAway.slots[1]!.status], ["full", "open"]);
eq("away booking doesn't fill the branch", daySlots(madhaav, away, { ...base, durationMinutes: 30 }).slots[0]!.status, "open");
// Room is exclusive
const room = daySlots(madhaav, [{ start: t(16), end: t(17), roomId: "laser" }], { ...base, durationMinutes: 30, roomId: "laser" });
eq("room 16:00 & 16:30 full, 17:00 open", room.slots.filter((s) => s.start >= t(16) && s.start <= t(17)).map((s) => s.status), ["full", "full", "open"]);
// Branch capacity when no doctor chosen
eq("branch cap", daySlots(madhaav, busy, { ...base, durationMinutes: 30 }).slots[0]!.status, "full");

// Day states
eq("holiday", daySlots({ ...madhaav, holiday: "Diwali" }, [], { ...base, durationMinutes: 30 }).state, "holiday");
eq("closed", daySlots({ ...madhaav, closed: true }, [], { ...base, durationMinutes: 30 }).state, "off");
eq("staff off", daySlots(madhaav, [], { ...base, durationMinutes: 30, staffOff: true }).state, "staff_off");
const allBooked = Array.from({ length: 20 }, (_, i) => ({ start: t(10) + i * 30, end: t(10) + i * 30 + 30, staffId: "doc" }));
eq("fully booked day", daySlots(madhaav, [...allBooked, ...allBooked], { ...base, durationMinutes: 30, staffId: "doc" }).state, "full");
// Today: notBefore marks earlier slots past
const today = daySlots(madhaav, [], { ...base, durationMinutes: 30, notBefore: t(17) });
eq("past slots (6 morning + 4:00, 4:30)", starts(today, "past").length, 8);
eq("today still open", today.state, "open");
eq("late evening → no time left", daySlots(madhaav, [], { ...base, durationMinutes: 30, notBefore: t(19, 45) }).state, "full");

// Timezone helpers (IST = UTC+5:30)
eq("zonedToUtc 10:00 IST", zonedToUtcIso("2026-11-18", t(10), "Asia/Kolkata"), "2026-11-18T04:30:00.000Z");
eq("zonedParts back", zonedParts("2026-11-18T04:30:00.000Z", "Asia/Kolkata"), { date: "2026-11-18", minutes: 600, weekday: 3 });
eq("IST date rolls at 18:30Z", zonedToday("Asia/Kolkata", new Date("2026-11-17T18:30:00Z")), "2026-11-18");
eq("addDays across month", addDays("2026-11-30", 1), "2026-12-01");
eq("weekdayOf", weekdayOf("2026-11-18"), 3);

console.log(`${pass} passed, ${fail} failed`);
