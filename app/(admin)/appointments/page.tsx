import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus, ChevronLeft, ChevronRight } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { APPOINTMENT_STATUSES, APPOINTMENT_TYPES, type AppointmentStatus, type AppointmentType } from "@/config/statuses";
import { can, requirePermission } from "@/lib/auth/staff";
import { branchCalendarFor, branchProviders } from "@/lib/scheduling";
import { createClient } from "@/lib/supabase/server";
import { addDays, minutesLabel, weekdayOf, zonedParts, zonedToday, zonedToUtcIso } from "@/lib/time";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Appointments" };

type View = "day" | "week" | "list";
const LEGEND: AppointmentStatus[] = ["tentative", "scheduled", "confirmed", "checked_in", "engaged", "completed", "no_show", "cancelled"];

type Appt = {
  id: string;
  status: AppointmentStatus;
  type: AppointmentType;
  date: string;
  start: number;
  end: number;
  who: string;
  code: string | null;
  services: string;
  staffId: string | null;
  staffName: string | null;
  roomName: string | null;
  branchCode: string;
  needsApproval: boolean;
  ref: string;
  web: boolean;
};

function lanes(items: Appt[]) {
  const ends: number[] = [];
  const placed = [...items]
    .sort((a, b) => a.start - b.start || b.end - a.end)
    .map((a) => {
      let lane = ends.findIndex((e) => e <= a.start);
      if (lane === -1) lane = ends.push(0) - 1;
      ends[lane] = a.end;
      return { ...a, lane };
    });
  return { placed, count: Math.max(1, ends.length) };
}

const statusStyle = (s: AppointmentStatus) => APPOINTMENT_STATUSES[s];

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string; view?: string; status?: string; approval?: string }>;
}) {
  const ctx = await requirePermission("appointments", "view");
  const sp = await searchParams;
  const branch = ctx.activeBranch;
  const view: View = sp.view === "week" || sp.view === "list" ? sp.view : branch ? "day" : "list";
  const supabase = await createClient();

  const tz = branch ? ((await supabase.from("branches").select("timezone").eq("id", branch.id).single()).data?.timezone ?? "Asia/Kolkata") : "Asia/Kolkata";
  const today = zonedToday(tz);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(sp.date ?? "") ? sp.date! : today;
  const weekStart = addDays(date, -((weekdayOf(date) + 6) % 7)); // Monday
  const [from, to] = view === "week" ? [weekStart, addDays(weekStart, 6)] : [date, date];
  const filter = new Set((sp.status ?? "").split(",").filter((s): s is AppointmentStatus => s in APPOINTMENT_STATUSES));
  const approvalOnly = sp.approval === "1";

  let q = supabase
    .from("appointments")
    .select(
      "id, status, type, starts_at, ends_at, guest_name, staff_id, needs_approval, ref, source, patients(full_name, code), staff:staff_profiles!appointments_staff_id_fkey(full_name), rooms(name), branches(code), appointment_services(services(name))",
    )
    .neq("status", "draft")
    .gte("starts_at", zonedToUtcIso(from, 0, tz))
    .lt("starts_at", zonedToUtcIso(addDays(to, 1), 0, tz))
    .order("starts_at");
  if (branch) q = q.eq("branch_id", branch.id);
  const { data: rows } = approvalOnly
    ? await supabase
        .from("appointments")
        .select(
          "id, status, type, starts_at, ends_at, guest_name, staff_id, needs_approval, ref, source, patients(full_name, code), staff:staff_profiles!appointments_staff_id_fkey(full_name), rooms(name), branches(code), appointment_services(services(name))",
        )
        .eq("needs_approval", true)
        .in("branch_id", branch ? [branch.id] : ctx.branches.map((b) => b.id))
        .order("starts_at")
    : await q;

  const all: Appt[] = (rows ?? []).map((r) => {
    const s = zonedParts(r.starts_at, tz);
    const e = zonedParts(r.ends_at, tz);
    const p = r.patients as { full_name: string; code: string } | null;
    return {
      id: r.id,
      status: r.status as AppointmentStatus,
      type: r.type as AppointmentType,
      date: s.date,
      start: s.minutes,
      end: e.date === s.date ? e.minutes : 24 * 60,
      who: p?.full_name ?? `${r.guest_name ?? "Guest"} (enquiry)`,
      code: p?.code ?? null,
      services: ((r.appointment_services ?? []) as { services: { name: string } | null }[]).map((x) => x.services?.name).filter(Boolean).join(", "),
      staffId: r.staff_id,
      staffName: (r.staff as { full_name: string } | null)?.full_name ?? null,
      roomName: (r.rooms as { name: string } | null)?.name ?? null,
      branchCode: (r.branches as { code: string } | null)?.code ?? "",
      needsApproval: r.needs_approval,
      ref: r.ref,
      web: r.source === "website",
    };
  });
  const counts = new Map<string, number>();
  for (const a of all) counts.set(a.status, (counts.get(a.status) ?? 0) + 1);
  const appts = filter.size ? all.filter((a) => filter.has(a.status)) : all;

  const { count: pendingApproval } = await supabase
    .from("appointments")
    .select("id", { count: "exact", head: true })
    .eq("needs_approval", true)
    .in("branch_id", branch ? [branch.id] : ctx.branches.map((b) => b.id));

  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { date, view, status: [...filter].join(",") || undefined, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    return `/appointments?${p}`;
  };
  const step = view === "week" ? 7 : 1;
  const heading =
    view === "week"
      ? `${new Date(`${from}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })} – ${new Date(`${to}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`
      : new Date(`${date}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <>
      <PageHeader
        eyebrow={`${branch ? branch.name : "All branches"} · ${appts.length} appointment${appts.length === 1 ? "" : "s"}`}
        title="Appointments"
        actions={
          can(ctx, "appointments", "create") && (
            <Link href="/appointments/new" className={buttonClass()}>
              <CalendarPlus className="size-4" aria-hidden /> Book appointment
            </Link>
          )
        }
      />

      {!!pendingApproval && can(ctx, "appointments", "approve") && !approvalOnly && (
        <Link href={href({ approval: "1", view: "list" })} className="mb-4 block rounded-[var(--radius-control)] bg-status-scheduled-tint px-4 py-2.5 text-sm text-status-scheduled hover:underline">
          {pendingApproval} past-dated appointment{pendingApproval === 1 ? "" : "s"} waiting for approval →
        </Link>
      )}

      <Card className="mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="flex items-center gap-1">
          <Link href={href({ date: addDays(date, -step) })} className={buttonClass("ghost", "sm")} aria-label="Previous">
            <ChevronLeft className="size-4" aria-hidden />
          </Link>
          <Link href={href({ date: today })} className={buttonClass("secondary", "sm")}>
            Today
          </Link>
          <Link href={href({ date: addDays(date, step) })} className={buttonClass("ghost", "sm")} aria-label="Next">
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        </div>
        <form action="/appointments" className="flex items-center gap-2">
          <input type="hidden" name="view" value={view} />
          <input type="date" name="date" defaultValue={date} aria-label="Go to date" className="h-8 rounded-[var(--radius-control)] border border-border bg-shell px-2 text-sm" />
          <button type="submit" className={buttonClass("ghost", "sm")}>
            Go
          </button>
        </form>
        <p className="font-semibold text-text">{approvalOnly ? "Waiting for approval" : heading}</p>
        <div className="ml-auto flex rounded-full bg-surface-sunken p-1 text-sm">
          {(["day", "week", "list"] as View[]).map((v) => (
            <Link
              key={v}
              href={href({ view: v, approval: undefined })}
              aria-current={view === v && !approvalOnly ? "page" : undefined}
              className={cn("rounded-full px-3.5 py-1 font-semibold capitalize", view === v && !approvalOnly ? "bg-surface text-text shadow-sm" : "text-text-muted")}
            >
              {v}
            </Link>
          ))}
        </div>
      </Card>

      {!branch && view !== "list" && !approvalOnly ? (
        <Card>
          <EmptyState title="Choose a branch">Pick a branch in the top bar to see its calendar, or use List view for all branches.</EmptyState>
        </Card>
      ) : approvalOnly || view === "list" ? (
        <ListView appts={appts} showBranch={!branch} canApprove={approvalOnly} />
      ) : view === "day" ? (
        <DayView appts={appts} branchId={branch!.id} date={date} />
      ) : (
        <WeekView appts={appts} from={from} today={today} dateHref={(d) => href({ date: d, view: "day" })} />
      )}

      <Card className="sticky bottom-3 mt-4 flex flex-wrap items-center gap-2 p-3 text-xs">
        <span className="font-semibold text-text-muted">Status</span>
        <Link href={href({ status: undefined })} className={cn("rounded-full px-2.5 py-1 font-semibold", filter.size === 0 ? "bg-primary text-white" : "bg-surface-sunken text-text-muted")}>
          All ({all.length})
        </Link>
        {LEGEND.map((s) => {
          const st = statusStyle(s);
          const on = filter.has(s);
          const next = new Set(filter);
          if (on) next.delete(s);
          else next.add(s);
          return (
            <Link
              key={s}
              href={href({ status: [...next].join(",") || undefined })}
              aria-pressed={on}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-semibold"
              style={on ? { background: st.color, color: "white" } : { background: st.tint === "transparent" ? "var(--color-surface-sunken)" : st.tint, color: st.color }}
            >
              <span className="size-1.5 rounded-full" style={{ background: on ? "white" : st.color }} />
              {st.label} {counts.get(s) ? `(${counts.get(s)})` : ""}
            </Link>
          );
        })}
        <span className="ml-auto flex items-center gap-3 text-text-muted">
          {(Object.keys(APPOINTMENT_TYPES) as AppointmentType[]).map((t) => (
            <span key={t} className="inline-flex items-center gap-1">
              <span className="size-3 rounded-sm border border-border" style={{ background: APPOINTMENT_TYPES[t].tint }} />
              {APPOINTMENT_TYPES[t].label}
            </span>
          ))}
        </span>
      </Card>
    </>
  );
}

function ApptCard({ a, compact = false, style }: { a: Appt; compact?: boolean; style?: React.CSSProperties }) {
  const st = statusStyle(a.status);
  return (
    <Link
      href={`/appointments/${a.id}`}
      style={{ background: APPOINTMENT_TYPES[a.type].tint, borderLeftColor: st.color, ...style }}
      className={cn(
        "block overflow-hidden rounded-[8px] border border-border border-l-[3px] px-2 py-1 text-[12px] leading-tight text-cocoa shadow-sm transition-shadow hover:shadow-[var(--shadow-pop)]",
        (a.status === "cancelled" || a.status === "no_show") && "opacity-60",
        "dashed" in st && "border-dashed",
      )}
      title={`${a.who} · ${a.services || APPOINTMENT_TYPES[a.type].label} · ${minutesLabel(a.start)}–${minutesLabel(a.end)} · ${st.label}`}
    >
      <span className="block truncate font-semibold">
        {a.web && <span className="mr-1 rounded bg-teal px-1 align-[1px] text-[9px] font-bold tracking-wide text-white">WEB</span>}
        {a.needsApproval && "⚑ "}
        {a.who}
      </span>
      <span className="block truncate">{a.services || APPOINTMENT_TYPES[a.type].label}</span>
      {!compact && (
        <span className="block truncate text-[11px] text-text-muted">
          {minutesLabel(a.start)} · <span style={{ color: st.color }}>{st.label}</span>
        </span>
      )}
    </Link>
  );
}

async function DayView({ appts, branchId, date }: { appts: Appt[]; branchId: string; date: string }) {
  const [providers, cal] = await Promise.all([branchProviders(branchId), branchCalendarFor(branchId, date)]);
  const rules = cal.rules(date);
  const axisStart = Math.floor(Math.min(rules.opens ?? 600, ...appts.map((a) => a.start)) / 60) * 60;
  const axisEnd = Math.ceil(Math.max(rules.closes ?? 1200, ...appts.map((a) => a.end)) / 60) * 60;
  const span = Math.max(60, axisEnd - axisStart);
  const pct = (m: number) => `${((m - axisStart) / span) * 100}%`;
  const hours = Array.from({ length: span / 60 + 1 }, (_, i) => axisStart + i * 60);

  const providerIds = new Set(providers.map((p) => p.id));
  const rows = [
    ...providers.map((p) => ({ id: p.id, name: p.name, sub: p.specialization ?? p.roleKey, items: appts.filter((a) => a.staffId === p.id) })),
    { id: "none", name: "Unassigned", sub: "No doctor chosen", items: appts.filter((a) => !a.staffId || !providerIds.has(a.staffId)) },
  ];

  if (rules.holiday || rules.closed) {
    return (
      <Card>
        <EmptyState title={rules.holiday ? `Closed: ${rules.holiday}` : "Branch closed this day"}>
          {appts.length ? `${appts.length} appointment(s) are still on this date; see List view.` : "No appointments."}
        </EmptyState>
      </Card>
    );
  }

  return (
    <Card className="overflow-x-auto">
      <div className="min-w-[900px]">
        <div className="flex border-b border-border bg-surface-sunken text-[11px] font-semibold text-text-muted">
          <div className="w-48 shrink-0 px-4 py-2">Provider</div>
          <div className="relative h-8 flex-1">
            {hours.map((h) => (
              <span key={h} className="absolute top-2 -translate-x-1/2" style={{ left: pct(h) }}>
                {minutesLabel(h).replace(":00", "")}
              </span>
            ))}
          </div>
        </div>
        {rows.map((row) => {
          const { placed, count } = lanes(row.items);
          return (
            <div key={row.id} className="flex border-b border-border last:border-b-0">
              <div className="w-48 shrink-0 border-r border-border px-4 py-3">
                <p className="truncate text-sm font-semibold text-text">{row.name}</p>
                <p className="truncate text-[11px] text-text-muted">{row.sub}</p>
              </div>
              <div className="relative flex-1" style={{ height: count * 58 + 10 }}>
                {hours.map((h) => (
                  <span key={h} className="absolute inset-y-0 w-px bg-border/70" style={{ left: pct(h) }} aria-hidden />
                ))}
                {rules.breaks.map((b) => (
                  <span
                    key={b.start}
                    className="absolute inset-y-0 bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,rgb(232_214_198/0.45)_6px,rgb(232_214_198/0.45)_12px)]"
                    style={{ left: pct(b.start), width: `calc(${pct(b.end)} - ${pct(b.start)})` }}
                    title="Break"
                    aria-hidden
                  />
                ))}
                {placed.map((a) => (
                  <ApptCard
                    key={a.id}
                    a={a}
                    style={{ position: "absolute", top: a.lane * 58 + 5, height: 52, left: pct(a.start), width: `calc(${pct(a.end)} - ${pct(a.start)} - 3px)` }}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function WeekView({ appts, from, today, dateHref }: { appts: Appt[]; from: string; today: string; dateHref: (d: string) => string }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  return (
    <Card className="overflow-x-auto">
      <div className="grid min-w-[900px] grid-cols-7 divide-x divide-border">
        {days.map((d) => {
          const items = appts.filter((a) => a.date === d).sort((a, b) => a.start - b.start);
          const dt = new Date(`${d}T12:00:00Z`);
          return (
            <div key={d} className="min-h-72">
              <Link
                href={dateHref(d)}
                className={cn("block border-b border-border px-3 py-2 text-center text-sm hover:bg-shell", d === today && "bg-[#E3EEF9] font-semibold text-peacock-deep")}
              >
                {dt.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" })} {dt.getUTCDate()}
              </Link>
              <div className="flex flex-col gap-1.5 p-2">
                {items.map((a) => (
                  <ApptCard key={a.id} a={a} />
                ))}
                {items.length === 0 && <p className="py-4 text-center text-xs text-text-faint">—</p>}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function ListView({ appts, showBranch, canApprove }: { appts: Appt[]; showBranch: boolean; canApprove: boolean }) {
  if (appts.length === 0) {
    return (
      <Card>
        <EmptyState title={canApprove ? "Nothing waiting for approval" : "No appointments"} />
      </Card>
    );
  }
  return (
    <Card className="overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead className="bg-surface-sunken text-left">
          <tr className="eyebrow !text-[11px]">
            <th className="px-5 py-3">Ref</th>
            <th className="px-5 py-3">When</th>
            <th className="px-5 py-3">Patient</th>
            <th className="px-5 py-3">Services</th>
            <th className="px-5 py-3">Doctor</th>
            <th className="px-5 py-3">Room</th>
            {showBranch && <th className="px-5 py-3">Branch</th>}
            <th className="px-5 py-3">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {appts.map((a) => {
            const st = statusStyle(a.status);
            return (
              <tr key={a.id} className="hover:bg-shell">
                <td className="whitespace-nowrap px-5 py-2.5 font-mono text-xs text-peacock-deep">{a.ref}</td>
                <td className="whitespace-nowrap px-5 py-2.5 tabular-nums">
                  {new Date(`${a.date}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })}, {minutesLabel(a.start)}
                </td>
                <td className="px-5 py-2.5">
                  <Link href={`/appointments/${a.id}`} className="font-semibold text-text hover:text-primary">
                    {a.web && <span className="mr-1 rounded bg-teal px-1 align-[1px] text-[9px] font-bold tracking-wide text-white">WEB</span>}
                    {a.needsApproval && "⚑ "}
                    {a.who}
                  </Link>
                  {a.code && <span className="ml-2 font-mono text-[11px] text-text-faint">{a.code}</span>}
                </td>
                <td className="px-5 py-2.5 text-text-muted">{a.services || APPOINTMENT_TYPES[a.type].label}</td>
                <td className="px-5 py-2.5">{a.staffName ?? "—"}</td>
                <td className="px-5 py-2.5">{a.roomName ?? "—"}</td>
                {showBranch && <td className="px-5 py-2.5">{a.branchCode}</td>}
                <td className="px-5 py-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: st.tint === "transparent" ? "var(--color-surface-sunken)" : st.tint, color: st.color }}>
                    <span className="size-1.5 rounded-full" style={{ background: st.color }} />
                    {st.label}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
