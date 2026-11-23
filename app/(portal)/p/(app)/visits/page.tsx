import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { CancelVisitButton, RateVisit } from "@/components/portal/widgets";
import { fmtWhen, hoursUntil, portalSettings, requirePatient } from "@/lib/portal";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MyRecord } from "../page";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "My visits" };

const STATUS: Record<string, { label: string; tone: "neutral" | "info" | "success" | "warning" | "danger" }> = {
  scheduled: { label: "Booked", tone: "warning" },
  confirmed: { label: "Confirmed", tone: "info" },
  checked_in: { label: "At the clinic", tone: "info" },
  engaged: { label: "In treatment", tone: "info" },
  completed: { label: "Completed", tone: "success" },
  no_show: { label: "Missed", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};
const ACTIVE = new Set(["scheduled", "confirmed", "checked_in", "engaged"]);

export default async function VisitsPage({ searchParams }: { searchParams: Promise<{ booked?: string; moved?: string; cancelled?: string; rate?: string }> }) {
  const sp = await searchParams;
  const me = await requirePatient();
  const [{ data }, settings] = await Promise.all([me.supabase.rpc("portal_my_record"), portalSettings(me.patient.business_id)]);
  const visits = (data as MyRecord | null)?.appointments ?? [];
  const now = Date.now();
  const upcoming = visits.filter((a) => ACTIVE.has(a.status) && new Date(a.ends_at).getTime() >= now).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const past = visits.filter((a) => !upcoming.includes(a));
  const doneIds = past.filter((a) => a.status === "completed").map((a) => a.id);
  const { data: rated } = doneIds.length ? await createAdminClient().from("patient_feedback").select("appointment_id").in("appointment_id", doneIds) : { data: [] as { appointment_id: string | null }[] };
  const ratedSet = new Set((rated ?? []).map((r) => r.appointment_id));

  return (
    <>
      {sp.booked && <div role="status" className="rounded-[var(--radius-control)] bg-status-completed-tint px-4 py-3 text-sm text-status-completed">Booked! The clinic will confirm your visit. You can see it below.</div>}
      {sp.cancelled && <div role="status" className="rounded-[var(--radius-control)] bg-shell px-4 py-3 text-sm text-text">Visit cancelled. Book again any time.</div>}
      {sp.moved && <div role="status" className="rounded-[var(--radius-control)] bg-status-completed-tint px-4 py-3 text-sm text-status-completed">Your visit has been moved.</div>}
      <Card>
        <CardHeader eyebrow="Appointments" title="Upcoming" actions={<Link href="/p/book" className={buttonClass("secondary", "sm")}>Book</Link>} />
        {upcoming.length ? (
          <ul className="divide-y divide-border">
            {upcoming.map((v) => {
              const w = fmtWhen(v.starts_at, v.timezone ?? undefined);
              const st = STATUS[v.status] ?? { label: v.status, tone: "neutral" as const };
              const open = ["scheduled", "confirmed"].includes(v.status);
              const canMove = open && hoursUntil(v.starts_at) >= settings.rescheduleMinHours;
              const canCancel = open && hoursUntil(v.starts_at) >= settings.cancelMinHours;
              return (
                <li key={v.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {w.day} <span className="font-normal text-text-muted">· {w.time}</span>
                      </p>
                      <p className="truncate text-sm">{v.services.join(", ") || "Appointment"}</p>
                      <p className="text-xs text-text-muted">
                        {v.branch}
                        {v.doctor ? ` · ${v.doctor}` : ""}
                        {v.ref ? ` · ${v.ref}` : ""}
                      </p>
                    </div>
                    <Badge tone={st.tone} className="shrink-0">
                      {st.label}
                    </Badge>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-4">
                    {canMove && (
                      <Link href={`/p/visits/${v.id}/reschedule`} className={buttonClass("secondary", "xs")}>
                        Reschedule
                      </Link>
                    )}
                    {canCancel && <CancelVisitButton id={v.id} />}
                    {open && !canMove && <span className="text-xs text-text-muted">To change this visit please call the clinic (less than {settings.rescheduleMinHours} hours to go).</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex flex-wrap items-center gap-3 px-5 pb-5 text-sm text-text-muted">
            No upcoming visits.
            <Link href="/p/book" className={buttonClass("primary", "sm")}>
              Book a visit
            </Link>
          </div>
        )}
      </Card>
      <Card>
        <CardHeader eyebrow="History" title="Past visits" />
        {past.length ? (
          <ul className="divide-y divide-border">
            {past.map((v) => {
              const w = fmtWhen(v.starts_at, v.timezone ?? undefined);
              const st = STATUS[v.status] ?? { label: v.status, tone: "neutral" as const };
              const rate = v.status === "completed" && !ratedSet.has(v.id);
              return (
                <li key={v.id} id={v.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {w.day} <span className="font-normal text-text-muted">· {w.time}</span>
                      </p>
                      <p className="truncate text-sm">{v.services.join(", ") || "Appointment"}</p>
                      <p className="text-xs text-text-muted">
                        {v.branch}
                        {v.doctor ? ` · ${v.doctor}` : ""}
                      </p>
                    </div>
                    <Badge tone={st.tone} className="shrink-0">
                      {st.label}
                    </Badge>
                  </div>
                  {rate &&
                    (sp.rate === v.id ? (
                      <div className="mt-3">
                        <RateVisit appointmentId={v.id} />
                      </div>
                    ) : (
                      <Link href={`/p/visits?rate=${v.id}#${v.id}`} className={buttonClass("secondary", "xs", "mt-2")}>
                        Rate this visit
                      </Link>
                    ))}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-5 pb-4 text-sm text-text-muted">Your past visits will be listed here.</p>
        )}
      </Card>
    </>
  );
}
