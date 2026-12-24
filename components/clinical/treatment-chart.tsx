import Link from "@/components/ui/link";
import { Badge } from "@/components/ui/card";
import { axisPos, monthSpan, type Course, type JourneyConsultation, type JourneyUpcoming } from "@/lib/treatment-journey";
import { cn } from "@/lib/utils";

const fmtDay = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const fmtShort = (d: string) => new Date(`${d.slice(0, 10)}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const fmtMonth = (ym: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" });
const qty = (n: number) => String(Number(n.toFixed(2)));

/**
 * The treatment chart: one card per course with progress, a month-by-month timeline (done visits filled,
 * planned sessions hollow, next due ringed) and the visit-by-visit table. Doctor consultations are listed
 * after the courses. `audience="patient"` shows only patient-facing fields (the portal passes no staff data).
 */
export function TreatmentChart({
  courses,
  consultations,
  upcoming = [],
  audience,
  today,
}: {
  courses: Course[];
  consultations: JourneyConsultation[];
  upcoming?: JourneyUpcoming[];
  audience: "staff" | "patient";
  today: string;
}) {
  const staff = audience === "staff";
  if (!courses.length && !consultations.length && !upcoming.length) {
    return (
      <p className="rounded-[var(--radius-card)] border border-border bg-surface px-5 py-8 text-center text-sm text-text-muted">
        {staff ? "No treatments or consultations recorded yet." : "Your treatments and doctor visits will appear here, visit by visit."}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {upcoming.length > 0 && <BookedVisits visits={upcoming} staff={staff} />}
      {courses.map((c) => (
        <CourseCard key={c.key} course={c} staff={staff} today={today} />
      ))}
      {consultations.length > 0 && (
        <section className="break-inside-avoid rounded-[var(--radius-card)] border border-border bg-surface">
          <header className="border-b border-border px-5 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Doctor</p>
            <h3 className="text-base font-semibold text-text">Consultations &amp; reviews ({consultations.length})</h3>
          </header>
          <ol className="divide-y divide-border">
            {[...consultations].reverse().map((v) => (
              <li key={v.id} className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-[8rem_1fr]">
                <span className="font-semibold tabular-nums text-text">{fmtDay(v.at)}</span>
                <span className="min-w-0">
                  <span className="text-text">
                    {v.doctor ?? "Doctor"} · {v.clinic}
                  </span>
                  {v.diagnosis.length > 0 && <span className="block text-text-muted">Diagnosis: {v.diagnosis.join(", ")}</span>}
                  {v.advice && <span className="block whitespace-pre-line text-text-muted">Advice: {v.advice}</span>}
                  {v.followUp && <span className="block text-text-muted">Review on {fmtDay(v.followUp)}</span>}
                  {staff && v.href && (
                    <Link href={v.href} className="text-xs font-semibold text-peacock hover:underline print:hidden">
                      Open consultation
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function CourseCard({ course: c, staff, today }: { course: Course; staff: boolean; today: string }) {
  const planned = c.upcoming.filter((u) => u.plannedDate).map((u) => u.plannedDate!) as string[];
  const ends = [c.lastAt, c.nextDue, ...planned, today].filter((d): d is string => !!d).sort();
  const first = (c.firstAt ?? ends[0] ?? today).slice(0, 7);
  const last = (ends[ends.length - 1] ?? today).slice(0, 7);
  const months = monthSpan(`${first}-01`, `${last}-01`);
  const percent = c.total ? Math.min(100, Math.round((c.done / c.total) * 100)) : null;
  const overdue = c.status === "ongoing" && c.nextDue && c.nextDue < today;

  return (
    <section className="break-inside-avoid rounded-[var(--radius-card)] border border-border bg-surface">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-5 py-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">{c.kind === "package" ? "Package" : "Treatment course"}</p>
          <h3 className="text-base font-semibold text-text">{c.name}</h3>
          <p className="mt-0.5 text-xs text-text-muted">
            {c.firstAt ? `Started ${fmtDay(c.firstAt)}` : "Not started"}
            {c.lastAt ? ` · last visit ${fmtDay(c.lastAt)}` : ""}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Badge tone={c.status === "completed" ? "success" : overdue ? "danger" : "info"}>
            {c.status === "completed" ? "Completed" : overdue ? "Next visit overdue" : "Ongoing"}
          </Badge>
          <span className="text-sm font-semibold tabular-nums text-text">{c.total ? `${c.done} of ${c.total} sessions` : `${c.done} visit${c.done === 1 ? "" : "s"}`}</span>
          {c.nextDue && c.status === "ongoing" && <span className="text-xs text-text-muted">Next due {fmtDay(c.nextDue)}</span>}
        </div>
      </header>

      {percent !== null && (
        <div className="px-5 pt-3">
          <div className="h-2 overflow-hidden rounded-full bg-surface-sunken" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Course progress">
            <div className="h-full rounded-full bg-status-completed" style={{ width: `${percent}%` }} />
          </div>
        </div>
      )}

      {/* Month timeline: filled = done, hollow = planned, ringed = next due. */}
      <div className="overflow-x-auto px-5 pb-2 pt-4">
        <div className="relative min-w-[28rem]" style={{ height: 52 }} aria-hidden>
          <div className="absolute inset-x-0 top-[18px] h-0.5 rounded bg-border" />
          {months.map((m, i) => (
            <div key={m} className="absolute top-[30px] -translate-x-1/2 text-[10px] text-text-muted" style={{ left: `${((i + 0.5) / months.length) * 100}%` }}>
              {fmtMonth(m)}
            </div>
          ))}
          {months.slice(1).map((m, i) => (
            <div key={`tick-${m}`} className="absolute top-[13px] h-3 w-px bg-border" style={{ left: `${((i + 1) / months.length) * 100}%` }} />
          ))}
          {c.upcoming
            .filter((u) => u.plannedDate)
            .map((u) => (
              <span
                key={`p-${u.seq}`}
                title={`Planned: ${u.name} · ${fmtDay(u.plannedDate!)}`}
                className="absolute top-[12px] size-3 -translate-x-1/2 rounded-full border-2 border-primary/60 bg-surface"
                style={{ left: `${axisPos(u.plannedDate!, months[0]!, months[months.length - 1]!) * 100}%` }}
              />
            ))}
          {c.visits.map((v, i) => (
            <span
              key={v.id}
              title={`Visit ${i + 1}: ${v.procedure} · ${fmtDay(v.at)}`}
              className="absolute top-[11px] size-3.5 -translate-x-1/2 rounded-full border-2 border-surface bg-status-completed shadow"
              style={{ left: `${axisPos(v.at.slice(0, 10), months[0]!, months[months.length - 1]!) * 100}%` }}
            />
          ))}
          {c.nextDue && c.status === "ongoing" && (
            <span
              title={`Next due ${fmtDay(c.nextDue)}`}
              className={cn("absolute top-[9px] size-[18px] -translate-x-1/2 rounded-full border-2", overdue ? "border-status-no-show" : "border-primary")}
              style={{ left: `${axisPos(c.nextDue, months[0]!, months[months.length - 1]!) * 100}%` }}
            />
          )}
        </div>
      </div>

      {c.visits.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-left text-sm">
            <thead className="border-y border-border bg-surface-sunken text-xs uppercase tracking-wide text-text-muted">
              <tr>
                <th className="px-5 py-2 font-semibold">Visit</th>
                <th className="px-3 py-2 font-semibold">Date</th>
                <th className="px-3 py-2 font-semibold">What was done</th>
                <th className="px-3 py-2 font-semibold">Products used</th>
                <th className="px-3 py-2 font-semibold">By</th>
                <th className="px-5 py-2 font-semibold">{staff ? "Notes" : "Aftercare"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border align-top">
              {c.visits.map((v, i) => (
                <tr key={v.id}>
                  <td className="px-5 py-2.5 font-semibold tabular-nums">{v.sessionSeq ?? i + 1}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                    {fmtShort(v.at)}
                    <span className="block text-xs text-text-muted">{v.at.slice(0, 4)}</span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="text-text">{v.procedure}</span>
                    {v.areas.length > 0 && <span className="block text-xs text-text-muted">{v.areas.join(", ")}</span>}
                    <span className="block text-xs text-text-muted">{v.clinic}</span>
                    {staff && v.parameters && v.parameters.length > 0 && (
                      <span className="block text-xs text-text-muted">{v.parameters.map((p) => `${p.label} ${p.value}`).join(" · ")}</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-text-muted">{v.products.length ? v.products.map((p) => `${p.name} × ${qty(p.qty)} ${p.unit}`).join(", ") : "—"}</td>
                  <td className="px-3 py-2.5 text-xs">
                    {v.by ?? "—"}
                    {v.byRole && <span className="block text-text-muted">{v.byRole}</span>}
                  </td>
                  <td className="px-5 py-2.5 text-xs text-text-muted">
                    {staff ? v.observations || "—" : v.aftercare || "—"}
                    {staff && v.aftercare && <span className="block">Aftercare: {v.aftercare}</span>}
                    {v.followUp && <span className="block">Next: {fmtDay(v.followUp)}</span>}
                    {staff && v.href && (
                      <Link href={v.href} className="block font-semibold text-peacock hover:underline print:hidden">
                        Open record
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {c.upcoming.length > 0 && (
        <p className="border-t border-border px-5 py-2.5 text-xs text-text-muted">
          Still to come: {c.upcoming.map((u) => `${u.name}${u.plannedDate ? ` (around ${fmtShort(u.plannedDate)})` : ""}`).join(" · ")}
        </p>
      )}
    </section>
  );
}

const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** Visits already booked (next sessions, reviews), so the chart shows what's coming as well as what's done. */
function BookedVisits({ visits, staff }: { visits: JourneyUpcoming[]; staff: boolean }) {
  return (
    <section className="break-inside-avoid rounded-[var(--radius-card)] border border-border bg-surface">
      <header className="border-b border-border px-5 py-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Coming up</p>
        <h3 className="text-base font-semibold text-text">Booked visits ({visits.length})</h3>
      </header>
      <ol className="divide-y divide-border">
        {visits.map((v) => (
          <li key={v.id} className="grid gap-1 px-5 py-3 text-sm sm:grid-cols-[11rem_1fr]">
            <span className="font-semibold tabular-nums text-text">{fmtWhen(v.at)}</span>
            <span className="min-w-0">
              <span className="text-text">
                {v.services.length ? v.services.join(", ") : v.type === "procedure" ? "Procedure" : "Consultation"}
              </span>
              <span className="block text-text-muted">
                {[v.clinic, v.with && `with ${v.with}`, v.status === "tentative" ? "to be confirmed" : null].filter(Boolean).join(" · ")}
              </span>
              {staff && v.href && (
                <Link href={v.href} className="text-xs font-semibold text-peacock hover:underline print:hidden">
                  Open booking
                </Link>
              )}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
