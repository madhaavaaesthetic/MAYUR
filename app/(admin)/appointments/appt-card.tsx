import Link from "@/components/ui/link";
import { Flag } from "lucide-react";
import { APPOINTMENT_STATUSES, APPOINTMENT_TYPES, type AppointmentStatus, type AppointmentType } from "@/config/statuses";
import { minutesLabel } from "@/lib/time";
import { cn } from "@/lib/utils";

/** One calendar entry, flattened on the server (times are minutes since midnight in the branch timezone). */
export type Appt = {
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
  roomId: string | null;
  roomName: string | null;
  branchCode: string;
  needsApproval: boolean;
  ref: string;
  web: boolean;
  alert: string | null;
  /** Minutes since check-in while still waiting to be seen. */
  waiting: number | null;
};

/** Statuses that can still be moved on the calendar (once the patient has arrived, the slot is history). */
export const MOVABLE: ReadonlySet<AppointmentStatus> = new Set(["tentative", "scheduled", "confirmed"]);

/** Greedy lane packing so overlapping bookings sit side by side instead of on top of each other. */
export function lanes<T extends { start: number; end: number }>(items: T[]) {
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

export function ApptCard({
  a,
  compact = false,
  style,
  className,
  ...rest
}: { a: Appt; compact?: boolean; style?: React.CSSProperties; className?: string } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  const st = APPOINTMENT_STATUSES[a.status];
  return (
    <Link
      href={`/appointments/${a.id}`}
      style={{ background: APPOINTMENT_TYPES[a.type].tint, borderLeftColor: st.color, ...style }}
      className={cn(
        "block overflow-hidden rounded-[8px] border border-border border-l-[3px] px-2 py-1 text-[12px] leading-tight text-cocoa shadow-sm transition-shadow hover:shadow-[var(--shadow-pop)]",
        (a.status === "cancelled" || a.status === "no_show") && "opacity-60",
        "dashed" in st && "border-dashed",
        className,
      )}
      title={`${a.who} · ${a.services || APPOINTMENT_TYPES[a.type].label} · ${minutesLabel(a.start)}–${minutesLabel(a.end)} · ${st.label}`}
      {...rest}
    >
      <span className="block truncate font-semibold">
        {a.web && <span className="mr-1 rounded bg-teal px-1 align-[1px] text-[9px] font-bold tracking-wide text-white">WEB</span>}
        {a.needsApproval && <Flag className="mr-0.5 inline size-3 align-[-1px] text-status-scheduled" aria-label="Needs approval" />}
        {a.alert && (
          <span className="mr-0.5 font-bold text-status-scheduled" title={a.alert}>
            !
          </span>
        )}
        {a.who}
      </span>
      <span className="block truncate">{a.services || APPOINTMENT_TYPES[a.type].label}</span>
      {a.waiting != null && (
        <span className={cn("block truncate text-[11px] font-semibold", a.waiting >= 20 ? "text-destructive" : "text-status-checked-in")} title="Waiting since check-in. Tell the patient about any delay (SOP 6.1).">
          Waiting {a.waiting} min{a.waiting >= 20 ? " — update the patient" : ""}
        </span>
      )}
      {!compact && (
        <span className="block truncate text-[11px] text-text-muted">
          {minutesLabel(a.start)} · <span style={{ color: st.color }}>{st.label}</span>
        </span>
      )}
    </Link>
  );
}
