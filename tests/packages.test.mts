import { defaultSteps, packageProgress, planSessions, reschedulePlan, type PlannedSession } from "@/lib/packages";

let pass = 0, fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log("FAIL", label, "\n  got ", JSON.stringify(got), "\n  want", JSON.stringify(want));
};
const throws = (label: string, fn: () => unknown) => {
  try { fn(); fail++; console.log("FAIL", label, "(did not throw)"); } catch { pass++; }
};

// PRP Hair Therapy: 6 sessions, 30 days apart
const prp = [1, 2, 3, 4, 5, 6].map((n) => ({ seq: n, name: `PRP ${n}`, gapDays: n === 1 ? 0 : 30 }));
const plan = planSessions("2026-11-20", prp);
eq("plan dates", plan.map((p) => p.plannedDate), ["2026-11-20", "2026-12-20", "2027-01-19", "2027-02-18", "2027-03-20", "2027-04-19"]);
eq("plan keeps names", plan[2]!.name, "PRP 3");
eq("unsorted input", planSessions("2026-11-20", [...prp].reverse())[0]!.plannedDate, "2026-11-20");
eq("default steps", defaultSteps(3, 14).map((s) => s.gapDays), [0, 14, 14]);
eq("default gap 0", planSessions("2026-11-20", defaultSteps(2)).map((p) => p.plannedDate), ["2026-11-20", "2026-11-20"]);

// Exit check: moving session 2 of 6 shifts 3–6 by the same days; session 1 (completed) untouched.
const sessions: PlannedSession[] = plan.map((p) => ({ seq: p.seq, plannedDate: p.plannedDate, status: p.seq === 1 ? "completed" : "pending" }));
const moved = reschedulePlan(sessions, 2, "2026-12-27"); // +7 days
eq("move 2 shifts 2–6 by 7 days", moved, [
  { seq: 2, plannedDate: "2026-12-27" },
  { seq: 3, plannedDate: "2027-01-26" },
  { seq: 4, plannedDate: "2027-02-25" },
  { seq: 5, plannedDate: "2027-03-27" },
  { seq: 6, plannedDate: "2027-04-26" },
]);
eq("session 1 not in changes", moved.some((c) => c.seq === 1), false);

// Booked later sessions keep their appointment; earlier move (negative delta) works.
const mixed: PlannedSession[] = sessions.map((s) => (s.seq === 4 ? { ...s, status: "scheduled" } : s));
eq("booked session 4 stays", reschedulePlan(mixed, 3, "2027-01-12").map((c) => c.seq), [3, 5, 6]);
eq("pull earlier by 7", reschedulePlan(mixed, 3, "2027-01-12").find((c) => c.seq === 5)!.plannedDate, "2027-03-13");
eq("same date → no change", reschedulePlan(sessions, 2, "2026-12-20"), []);
throws("completed can't move", () => reschedulePlan(sessions, 1, "2026-11-25"));
throws("booked can't move", () => reschedulePlan(mixed, 4, "2027-03-01"));
throws("unknown session", () => reschedulePlan(sessions, 9, "2027-03-01"));
eq("missed sessions shift too", reschedulePlan(sessions.map((s) => (s.seq === 5 ? { ...s, status: "missed" } : s)), 4, "2027-02-20").map((c) => c.seq), [4, 5, 6]);
eq("unplanned later sessions stay unplanned", reschedulePlan([{ seq: 1, plannedDate: "2026-11-20", status: "pending" }, { seq: 2, plannedDate: null, status: "pending" }], 1, "2026-11-22"), [{ seq: 1, plannedDate: "2026-11-22" }]);

eq("progress", packageProgress([{ status: "completed" }, { status: "completed" }, { status: "pending" }, { status: "cancelled" }]), { done: 2, total: 3, remaining: 1, percent: 67 });
eq("progress empty", packageProgress([]).percent, 0);

console.log(`${pass} passed, ${fail} failed`);
