/**
 * Treatment chart: a patient's visits grouped into courses (a package of N sessions, or repeated sessions
 * of the same treatment), so a long course — e.g. 8 months of hair treatment — reads visit by visit with
 * its progress and next due date. Pure functions: the same chart is built for staff and for the patient
 * portal, each from its own data source (the portal gets patient-safe fields only).
 */

export type JourneyTreatment = {
  id: string;
  at: string; // ISO timestamp
  procedure: string;
  serviceId: string | null;
  service: string | null;
  clinic: string;
  by: string | null;
  byRole: string | null;
  areas: string[];
  products: { name: string; qty: number; unit: string }[];
  aftercare: string | null;
  followUp: string | null; // YYYY-MM-DD
  packageInstanceId: string | null;
  packageName: string | null;
  sessionSeq: number | null;
  packageTotal: number | null;
  /** Staff only. */
  parameters?: { label: string; value: string }[];
  observations?: string | null;
  href?: string;
};

export type JourneyConsultation = {
  id: string;
  at: string;
  doctor: string | null;
  clinic: string;
  diagnosis: string[];
  advice: string | null;
  followUp: string | null;
  href?: string;
};

/** A visit already booked and not yet done (shown on the chart as "Booked visits"). */
export type JourneyUpcoming = {
  id: string;
  at: string;
  type: string;
  status: string;
  services: string[];
  clinic: string;
  with: string | null;
  href?: string;
};

export type JourneyPackage = {
  id: string;
  name: string;
  status: string;
  total: number;
  startDate: string | null;
  validTill: string | null;
  sessions: { seq: number; name: string; plannedDate: string | null; status: string; completedAt: string | null }[];
};

export type Course = {
  key: string;
  name: string;
  kind: "package" | "treatment";
  visits: JourneyTreatment[];
  /** Sessions still to come (packages): seq, name and the planned date if set. */
  upcoming: { seq: number; name: string; plannedDate: string | null }[];
  done: number;
  total: number | null;
  firstAt: string | null;
  lastAt: string | null;
  nextDue: string | null; // YYYY-MM-DD
  status: "ongoing" | "completed";
};

const day = (iso: string) => iso.slice(0, 10);
const norm = (s: string) => s.trim().toLowerCase();

/** Groups treatment visits into courses: by package when the visit was a package session, else by service (or procedure name). */
export function buildCourses(treatments: JourneyTreatment[], packages: JourneyPackage[], today: string): Course[] {
  const byKey = new Map<string, Course>();
  const sorted = [...treatments].sort((a, b) => a.at.localeCompare(b.at));

  for (const p of packages) {
    byKey.set(`pkg:${p.id}`, {
      key: `pkg:${p.id}`,
      name: p.name,
      kind: "package",
      visits: [],
      upcoming: p.sessions
        .filter((s) => s.status !== "completed" && s.status !== "cancelled" && s.status !== "skipped")
        .map((s) => ({ seq: s.seq, name: s.name, plannedDate: s.plannedDate })),
      done: p.sessions.filter((s) => s.status === "completed").length,
      total: p.total || p.sessions.length || null,
      firstAt: p.startDate,
      lastAt: null,
      nextDue: null,
      status: p.status === "completed" ? "completed" : "ongoing",
    });
  }

  for (const t of sorted) {
    const key = t.packageInstanceId ? `pkg:${t.packageInstanceId}` : t.serviceId ? `svc:${t.serviceId}` : `proc:${norm(t.procedure)}`;
    let c = byKey.get(key);
    if (!c) {
      c = {
        key,
        name: t.packageName ?? t.service ?? t.procedure,
        kind: t.packageInstanceId ? "package" : "treatment",
        visits: [],
        upcoming: [],
        done: 0,
        total: t.packageTotal,
        firstAt: null,
        lastAt: null,
        nextDue: null,
        status: "ongoing",
      };
      byKey.set(key, c);
    }
    c.visits.push(t);
  }

  for (const c of byKey.values()) {
    if (c.visits.length) {
      c.firstAt = c.firstAt && c.firstAt < day(c.visits[0]!.at) ? c.firstAt : day(c.visits[0]!.at);
      c.lastAt = day(c.visits[c.visits.length - 1]!.at);
    }
    if (c.kind === "treatment") c.done = c.visits.length;
    else c.done = Math.max(c.done, c.visits.length);
    // Next due: the next planned package session, else the latest follow-up date still ahead.
    const planned = c.upcoming.map((u) => u.plannedDate).filter((d): d is string => !!d).sort();
    const follow = c.visits.map((v) => v.followUp).filter((d): d is string => !!d && d >= today).sort();
    c.nextDue = planned.find((d) => d >= today) ?? follow[follow.length - 1] ?? planned[0] ?? null;
    if (c.kind === "package" && c.total && c.done >= c.total) c.status = "completed";
    if (c.kind === "treatment" && !c.nextDue && c.lastAt && c.lastAt < shift(today, -120)) c.status = "completed";
  }

  return [...byKey.values()]
    .filter((c) => c.visits.length || c.upcoming.length)
    .sort((a, b) => Number(a.status === "completed") - Number(b.status === "completed") || (b.lastAt ?? b.firstAt ?? "").localeCompare(a.lastAt ?? a.firstAt ?? ""));
}

function shift(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Months covered by a course chart, first to last (inclusive), as YYYY-MM. */
export function monthSpan(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const end = Number(to.slice(0, 4)) * 12 + Number(to.slice(5, 7));
  while (y * 12 + m <= end && out.length < 60) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) (m = 1), (y += 1);
  }
  return out;
}

/** Position (0..1) of a date on the axis from the first day of `first` month to the last day of `last` month. */
export function axisPos(date: string, first: string, last: string): number {
  const start = Date.UTC(Number(first.slice(0, 4)), Number(first.slice(5, 7)) - 1, 1);
  const end = Date.UTC(Number(last.slice(0, 4)), Number(last.slice(5, 7)), 1);
  const t = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
  return Math.min(1, Math.max(0, (t - start) / Math.max(1, end - start)));
}
