"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { changeStatus, rescheduleAppointment } from "../actions";
import { SlotPicker, type SlotValue } from "../slot-picker";

type Status = "draft" | "tentative" | "scheduled" | "confirmed" | "checked_in" | "engaged" | "completed" | "no_show" | "cancelled";
type Target = "confirmed" | "scheduled" | "checked_in" | "engaged" | "completed" | "no_show" | "cancelled";

const ACTIONS: Record<Status, { to: Target; label: string; variant: "primary" | "secondary" | "ghost" }[]> = {
  draft: [],
  tentative: [
    { to: "confirmed", label: "Confirm", variant: "primary" },
    { to: "scheduled", label: "Mark scheduled", variant: "secondary" },
  ],
  scheduled: [
    { to: "checked_in", label: "Check in", variant: "primary" },
    { to: "confirmed", label: "Confirm", variant: "secondary" },
    { to: "no_show", label: "No-show", variant: "ghost" },
  ],
  confirmed: [
    { to: "checked_in", label: "Check in", variant: "primary" },
    { to: "scheduled", label: "Mark as not confirmed", variant: "ghost" },
    { to: "no_show", label: "No-show", variant: "ghost" },
  ],
  checked_in: [
    { to: "engaged", label: "Start treatment", variant: "primary" },
    { to: "completed", label: "Check out", variant: "secondary" },
  ],
  engaged: [{ to: "completed", label: "Check out", variant: "primary" }],
  no_show: [{ to: "scheduled", label: "Reinstate", variant: "secondary" }],
  completed: [],
  cancelled: [],
};

const CANCELLABLE: Status[] = ["tentative", "scheduled", "confirmed", "checked_in"];
const RESCHEDULABLE: Status[] = ["tentative", "scheduled", "confirmed", "no_show"];

export function AppointmentActions({
  id,
  status,
  branchId,
  today,
  durationMinutes,
  staffId,
  roomId,
  providers,
  rooms,
  canManual,
}: {
  id: string;
  status: Status;
  branchId: string;
  today: string;
  durationMinutes: number;
  staffId: string | null;
  roomId: string | null;
  providers: { id: string; name: string }[];
  rooms: { id: string; name: string }[];
  canManual: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [panel, setPanel] = useState<"none" | "cancel" | "reschedule">("none");
  const [reason, setReason] = useState("");
  const [slot, setSlot] = useState<SlotValue>(null);
  const [newStaff, setNewStaff] = useState(staffId);
  const [newRoom, setNewRoom] = useState(roomId);

  const run = (fn: () => Promise<{ error?: string }>, after?: () => void) =>
    start(async () => {
      setError("");
      const r = await fn();
      if (r.error) setError(r.error);
      else after?.();
    });

  return (
    <div className="flex flex-col gap-4">
      {error && <FormMessage>{error}</FormMessage>}
      <div className="flex flex-wrap gap-2">
        {ACTIONS[status].map((a) => (
          <Button key={a.to} variant={a.variant} size="sm" pending={pending} onClick={() => run(() => changeStatus(id, a.to))}>
            {a.label}
          </Button>
        ))}
        {RESCHEDULABLE.includes(status) && (
          <Button variant="secondary" size="sm" pending={pending} onClick={() => setPanel(panel === "reschedule" ? "none" : "reschedule")}>
            Reschedule
          </Button>
        )}
        {CANCELLABLE.includes(status) && (
          <Button variant="ghost" size="sm" pending={pending} onClick={() => setPanel(panel === "cancel" ? "none" : "cancel")} className="text-destructive">
            Cancel appointment
          </Button>
        )}
      </div>

      {panel === "cancel" && (
        <div className="flex flex-wrap items-end gap-2 rounded-[var(--radius-control)] border border-border p-3">
          <Field label="Reason" htmlFor="cancel-reason" className="min-w-60 flex-1">
            <Input id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Patient called to cancel" maxLength={300} />
          </Field>
          <Button variant="destructive" size="sm" pending={pending} disabled={!reason.trim()} onClick={() => run(() => changeStatus(id, "cancelled", reason), () => setPanel("none"))}>
            Confirm cancellation
          </Button>
        </div>
      )}

      {panel === "reschedule" && (
        <div className="flex flex-col gap-4 rounded-[var(--radius-control)] border border-border p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Doctor" htmlFor="rs-staff">
              <Select id="rs-staff" value={newStaff ?? ""} onChange={(e) => (setNewStaff(e.target.value || null), setSlot(null))}>
                <option value="">Any available</option>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Room" htmlFor="rs-room">
              <Select id="rs-room" value={newRoom ?? ""} onChange={(e) => (setNewRoom(e.target.value || null), setSlot(null))}>
                <option value="">No specific room</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <SlotPicker
            branchId={branchId}
            from={today}
            durationMinutes={durationMinutes}
            staffId={newStaff}
            roomId={newRoom}
            excludeAppointmentId={id}
            value={slot}
            onChange={setSlot}
            canManual={canManual}
          />
          <Button
            size="sm"
            className="self-end"
            pending={pending} disabled={!slot}
            onClick={() =>
              slot &&
              run(
                () => rescheduleAppointment({ appointmentId: id, date: slot.date, startMinutes: slot.start, staffId: newStaff, roomId: newRoom, manual: slot.manual }),
                () => setPanel("none"),
              )
            }
          >
            Move appointment
          </Button>
        </div>
      )}
    </div>
  );
}
