import { axisPos, buildCourses, monthSpan, type JourneyPackage, type JourneyTreatment } from "@/lib/treatment-journey";

let pass = 0, fail = 0;
const eq = (label: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? pass++ : fail++;
  if (!ok) console.log("FAIL", label, "\n  got ", JSON.stringify(got), "\n  want", JSON.stringify(want));
};

const tx = (o: Partial<JourneyTreatment> & { at: string }): JourneyTreatment => ({
  id: o.at, procedure: "PRP Hair Treatment", serviceId: "svc-prp", service: "PRP Hair Treatment", clinic: "Thane West", by: "Ritika", byRole: "Technician",
  areas: [], products: [], aftercare: null, followUp: null, packageInstanceId: null, packageName: null, sessionSeq: null, packageTotal: null, ...o,
});

// Repeated sessions of one service (no package) form one course, oldest first.
const monthly = [tx({ at: "2026-06-10T10:00:00Z" }), tx({ at: "2026-04-10T10:00:00Z" }), tx({ at: "2026-05-10T10:00:00Z", followUp: "2026-12-30" })];
const c1 = buildCourses(monthly, [], "2026-12-21");
eq("one course for the same service", c1.length, 1);
eq("visits sorted, counted", [c1[0]!.visits.map((v) => v.at.slice(0, 7)), c1[0]!.done], [["2026-04", "2026-05", "2026-06"], 3]);
eq("span and next due from follow-up", [c1[0]!.firstAt, c1[0]!.lastAt, c1[0]!.nextDue], ["2026-04-10", "2026-06-10", "2026-12-30"]);
eq("ongoing while a follow-up is ahead", c1[0]!.status, "ongoing");

// Old course with no follow-up ahead counts as completed.
const old = buildCourses([tx({ at: "2025-01-10T10:00:00Z" })], [], "2026-12-21");
eq("old course completed", old[0]!.status, "completed");

// A package of 8 sessions: visits linked by package, upcoming sessions and next planned date.
const pkg: JourneyPackage = {
  id: "pk1", name: "Hair Regrowth · 8 sessions", status: "active", total: 8, startDate: "2026-05-01", validTill: "2027-01-01",
  sessions: Array.from({ length: 8 }, (_, i) => ({ seq: i + 1, name: `Session ${i + 1}`, plannedDate: `2026-${String(5 + i).padStart(2, "0")}-15`, status: i < 3 ? "completed" : "pending", completedAt: null })),
};
const inPkg = [1, 2, 3].map((n) => tx({ at: `2026-0${4 + n}-15T10:00:00Z`, packageInstanceId: "pk1", packageName: pkg.name, sessionSeq: n, packageTotal: 8 }));
const c2 = buildCourses([...inPkg, tx({ at: "2026-08-01T10:00:00Z", serviceId: "svc-hf", service: "Hydrafacial", procedure: "Hydrafacial" })], [pkg], "2026-08-20");
const p = c2.find((c) => c.kind === "package")!;
eq("package progress", [p.done, p.total, p.upcoming.length], [3, 8, 5]);
eq("package next due is the next planned session from today", p.nextDue, "2026-09-15");
eq("other service is its own course", c2.filter((c) => c.kind === "treatment").map((c) => c.name), ["Hydrafacial"]);

// Chart axis helpers.
eq("8-month span", monthSpan("2026-05-15", "2026-12-15"), ["2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]);
eq("axis start/end", [axisPos("2026-05-01", "2026-05", "2026-06"), axisPos("2026-07-01", "2026-05", "2026-06")], [0, 1]);
eq("year rollover span", monthSpan("2026-11-02", "2027-02-01"), ["2026-11", "2026-12", "2027-01", "2027-02"]);

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
