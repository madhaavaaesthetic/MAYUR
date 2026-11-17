import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, Clock, DoorOpen, Stethoscope } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Avatar, Badge, Card, CardHeader } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form";
import { APPOINTMENT_STATUSES, APPOINTMENT_TYPES, type AppointmentStatus, type AppointmentType } from "@/config/statuses";
import { can, requirePermission } from "@/lib/auth/staff";
import { branchProviders } from "@/lib/scheduling";
import { createClient } from "@/lib/supabase/server";
import { minutesLabel, zonedParts, zonedToday } from "@/lib/time";
import { formatDateTime, formatPhone } from "@/lib/utils";
import { approveAppointment } from "../actions";
import { AppointmentActions } from "./appointment-actions";

export const metadata: Metadata = { title: "Appointment" };

export default async function AppointmentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ booked?: string }> }) {
  const ctx = await requirePermission("appointments", "view");
  const { id } = await params;
  const { booked } = await searchParams;
  const supabase = await createClient();

  const { data: a } = await supabase
    .from("appointments")
    .select(
      "*, patients(id, full_name, code, phone), staff:staff_profiles!appointments_staff_id_fkey(full_name), booker:staff_profiles!appointments_booked_by_fkey(full_name), rooms(name), branches(id, name, code, timezone), appointment_services(duration_minutes, services(name))",
    )
    .eq("id", id)
    .maybeSingle();
  if (!a) notFound();

  const branch = a.branches as { id: string; name: string; code: string; timezone: string };
  const patient = a.patients as { id: string; full_name: string; code: string; phone: string | null } | null;
  const tz = branch.timezone;
  const s = zonedParts(a.starts_at, tz);
  const e = zonedParts(a.ends_at, tz);
  const status = a.status as AppointmentStatus;
  const st = APPOINTMENT_STATUSES[status];
  const services = (a.appointment_services ?? []) as { duration_minutes: number; services: { name: string } | null }[];
  const duration = Math.round((new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60_000);

  const [{ data: history }, providers, { data: rooms }] = await Promise.all([
    supabase.from("appointment_status_history").select("id, from_status, to_status, at, note, staff_profiles(full_name)").eq("appointment_id", a.id).order("at"),
    branchProviders(branch.id),
    supabase.from("rooms").select("id, name").eq("branch_id", branch.id).eq("is_active", true).order("name"),
  ]);

  return (
    <div className="mx-auto max-w-5xl">
      {booked && (
        <div className="mb-5">
          <FormMessage tone="success">Appointment booked.</FormMessage>
        </div>
      )}
      {a.needs_approval && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] bg-status-scheduled-tint px-4 py-2.5 text-sm text-status-scheduled">
          <span>This entry is for a time that had already passed and needs a manager&apos;s approval.</span>
          {can(ctx, "appointments", "approve") && (
            <form action={approveAppointment.bind(null, a.id)}>
              <button type="submit" className={buttonClass("secondary", "sm")}>
                Approve
              </button>
            </form>
          )}
        </div>
      )}

      <Card className="mb-6 p-5 md:p-6">
        <div className="flex flex-wrap items-start gap-5">
          <Avatar name={patient?.full_name ?? a.guest_name ?? "Guest"} className="size-14 text-lg" />
          <div className="min-w-0 flex-1">
            <p className="eyebrow">
              {APPOINTMENT_TYPES[a.type as AppointmentType].label} · {branch.name}
            </p>
            <h1 className="font-display text-[26px] leading-tight text-text">
              {patient ? (
                <Link href={`/patients/${patient.id}`} className="hover:text-primary">
                  {patient.full_name}
                </Link>
              ) : (
                <>{a.guest_name} <span className="text-base text-text-muted">(enquiry, not registered)</span></>
              )}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-muted">
              <span className="rounded-full bg-[#E3EEF9] px-2.5 py-0.5 font-mono text-xs font-semibold text-peacock-deep" title="Booking reference (the number given to the patient)">
                {a.ref}
              </span>
              {patient && <span className="rounded-full bg-surface-sunken px-2.5 py-0.5 font-mono text-xs text-text" title="Patient number">{patient.code}</span>}
              <span className="tabular-nums">{formatPhone(patient?.phone ?? a.guest_phone)}</span>
              {a.source === "website" && <Badge tone="info">Booked on website</Badge>}
            </div>
          </div>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold"
            style={{ background: st.tint === "transparent" ? "var(--color-surface-sunken)" : st.tint, color: st.color }}
          >
            <span className="size-2 rounded-full" style={{ background: st.color }} />
            {st.label}
          </span>
        </div>

        <dl className="mt-6 grid gap-4 border-t border-border pt-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex gap-2">
            <CalendarDays className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
            <div>
              <dt className="text-xs text-text-muted">Date</dt>
              <dd className="font-semibold">{new Date(`${s.date}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })}</dd>
            </div>
          </div>
          <div className="flex gap-2">
            <Clock className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
            <div>
              <dt className="text-xs text-text-muted">Time</dt>
              <dd className="font-semibold tabular-nums">
                {minutesLabel(s.minutes)} – {minutesLabel(e.date === s.date ? e.minutes : 1440)} <span className="font-normal text-text-muted">({duration} min)</span>
              </dd>
            </div>
          </div>
          <div className="flex gap-2">
            <Stethoscope className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
            <div>
              <dt className="text-xs text-text-muted">Doctor</dt>
              <dd className="font-semibold">{(a.staff as { full_name: string } | null)?.full_name ?? "Any available"}</dd>
            </div>
          </div>
          <div className="flex gap-2">
            <DoorOpen className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
            <div>
              <dt className="text-xs text-text-muted">Room</dt>
              <dd className="font-semibold">{(a.rooms as { name: string } | null)?.name ?? "—"}</dd>
            </div>
          </div>
        </dl>

        {services.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {services.map((sv, i) => (
              <Badge key={i} tone="info">
                {sv.services?.name} · {sv.duration_minutes} min
              </Badge>
            ))}
          </div>
        )}
        {a.notes && <p className="mt-4 rounded-[var(--radius-control)] bg-surface-sunken px-3 py-2 text-sm">{a.notes}</p>}
        {a.cancellation_reason && <p className="mt-3 text-sm text-destructive">Cancelled: {a.cancellation_reason}</p>}
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title="Actions" />
          <div className="p-5">
            {can(ctx, "appointments", "edit") ? (
              <AppointmentActions
                id={a.id}
                status={status as Parameters<typeof AppointmentActions>[0]["status"]}
                branchId={branch.id}
                today={zonedToday(tz)}
                durationMinutes={duration}
                staffId={a.staff_id}
                roomId={a.room_id}
                providers={providers.map((p) => ({ id: p.id, name: p.name }))}
                rooms={(rooms ?? []).map((r) => ({ id: r.id, name: r.name }))}
                canManual={can(ctx, "appointments", "manual_slot")}
              />
            ) : (
              <p className="text-sm text-text-muted">You can view this appointment but not change it.</p>
            )}
            {(status === "scheduled" || status === "confirmed") && (
              <p className="mt-4 text-xs text-text-muted">Outstanding dues will show here at check-in once Billing (M3) is live.</p>
            )}
            {!patient && (
              <p className="mt-4 text-xs text-text-muted">
                To confirm this enquiry, register the person under{" "}
                <Link href="/patients/new" className="text-primary hover:underline">
                  Patients
                </Link>{" "}
                and book a confirmed appointment for them; then cancel this hold.
              </p>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="History" />
          <ol className="flex flex-col gap-3 p-5 text-sm">
            {(history ?? []).map((h) => {
              const to = APPOINTMENT_STATUSES[h.to_status as AppointmentStatus];
              return (
                <li key={h.id} className="flex gap-3">
                  <span className="mt-1.5 size-2 shrink-0 rounded-full" style={{ background: to?.color ?? "var(--color-clay)" }} />
                  <div>
                    <p>
                      <span className="font-semibold">{h.from_status ? to?.label ?? h.to_status : `Booked as ${to?.label ?? h.to_status}`}</span>
                      {" · "}
                      {(h.staff_profiles as { full_name: string } | null)?.full_name ?? "system"}
                    </p>
                    <p className="text-xs text-text-muted">{formatDateTime(h.at)}</p>
                    {h.note && <p className="text-xs text-text-muted">“{h.note}”</p>}
                  </div>
                </li>
              );
            })}
            <li className="text-xs text-text-muted">
              Booked by {(a.booker as { full_name: string } | null)?.full_name ?? "—"} via {a.source.replace("_", "-")}
            </li>
          </ol>
        </Card>
      </div>
    </div>
  );
}
