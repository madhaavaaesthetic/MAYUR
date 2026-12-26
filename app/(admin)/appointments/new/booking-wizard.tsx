"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useSubmitKey } from "@/components/use-submit-key";
import { Check, Search, UserPlus } from "lucide-react";
import { DraftNotice, sendWithDraft, useDraft } from "@/components/drafts";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { cn, formatPhone } from "@/lib/utils";
import { bookAppointment, quickRegisterPatient, searchPatients } from "../actions";
import { formatSlotTime, SlotPicker, type SlotValue } from "../slot-picker";

type PatientPick = { id: string; code: string; name: string; phone: string | null };
type Service = { id: string; code: string; name: string; category: string; duration: number; requiresRole: string | null; preparation: string | null };
type Provider = { id: string; name: string; roleKey: string; specialization: string | null };
type Room = { id: string; name: string; spaceType: string };

const STEPS = ["Patient", "Services", "Doctor & time", "Confirm"] as const;
const TYPES = [
  { value: "consultation", label: "Consultation" },
  { value: "procedure", label: "Procedure" },
  { value: "follow_up", label: "Follow-up" },
  { value: "counselling", label: "Counselling" },
] as const;

export function BookingWizard({
  branch,
  today,
  services,
  providers,
  rooms,
  canManual,
  canRegister,
  freeConsultationWeekday,
  initialPatient,
  initialServiceIds = [],
  packageSession = null,
  canBill = false,
  mode = "any",
}: {
  branch: { id: string; name: string; code: string };
  today: string;
  services: Service[];
  providers: Provider[];
  rooms: Room[];
  canManual: boolean;
  canRegister: boolean;
  freeConsultationWeekday: number;
  initialPatient: PatientPick | null;
  initialServiceIds?: string[];
  /** Booking a package session: the appointment is linked to it after booking. */
  packageSession?: { id: string; label: string } | null;
  canBill?: boolean;
  /** "procedure": procedure-only booking (type fixed, person doing it gets a task). */
  mode?: "any" | "procedure";
}) {
  const procedureOnly = mode === "procedure";
  const [step, setStep] = useState(initialPatient ? 1 : 0);
  const [patient, setPatient] = useState<PatientPick | null>(initialPatient);
  const [guest, setGuest] = useState<{ name: string; phone: string } | null>(null);
  const [serviceIds, setServiceIds] = useState<string[]>(initialServiceIds);
  const [type, setType] = useState<(typeof TYPES)[number]["value"]>(procedureOnly ? "procedure" : "consultation");
  const [typeTouched, setTypeTouched] = useState(procedureOnly);
  const [duration, setDuration] = useState(30);
  const [durationTouched, setDurationTouched] = useState(false);
  const [staffId, setStaffId] = useState<string | null>(null);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [slot, setSlot] = useState<SlotValue>(null);
  const [status, setStatus] = useState<"confirmed" | "scheduled" | "tentative">("confirmed");
  const [source, setSource] = useState<"staff" | "phone" | "whatsapp" | "walk_in" | "website">("staff");
  const [notes, setNotes] = useState("");
  const [billNow, setBillNow] = useState(false);
  const [error, setError] = useState("");
  const [submitting, startSubmit] = useTransition();
  const submitKey = useSubmitKey();

  // Half-made booking kept in this tab (per branch, patient and package session), so checking the
  // calendar or the patient's file and coming back doesn't start it over.
  const draft = useDraft(
    `booking${procedureOnly ? "-procedure" : ""}:${branch.id}:${initialPatient?.id ?? ""}:${packageSession?.id ?? ""}:${initialServiceIds.join(",")}`,
    { step, patient, guest, serviceIds, type, typeTouched, duration, durationTouched, staffId, roomId, slot, status, source, notes, billNow },
    (d) => {
      const known = new Set(services.map((x) => x.id));
      setPatient(d.patient);
      setGuest(d.guest);
      setServiceIds(d.serviceIds.filter((id) => known.has(id)));
      setType(d.type);
      setTypeTouched(d.typeTouched);
      setDuration(d.duration);
      setDurationTouched(d.durationTouched);
      setStaffId(d.staffId && providers.some((x) => x.id === d.staffId) ? d.staffId : null);
      setRoomId(d.roomId && rooms.some((x) => x.id === d.roomId) ? d.roomId : null);
      const slotOk = !!d.slot && d.slot.date >= today;
      setSlot(slotOk ? d.slot : null);
      setStatus(d.status);
      setSource(d.source);
      setNotes(d.notes);
      setBillNow(d.billNow);
      setStep(Math.min(d.step, slotOk ? 3 : 2));
    },
  );

  const chosen = services.filter((s) => serviceIds.includes(s.id));
  const needsDoctor = chosen.some((s) => s.requiresRole === "doctor");
  const eligibleProviders = needsDoctor ? providers.filter((p) => p.roleKey !== "therapist") : providers;

  // Sensible defaults that follow the services until the user overrides them.
  useEffect(() => {
    if (!durationTouched) setDuration(Math.max(15, chosen.reduce((sum, s) => sum + s.duration, 0) || 30));
    if (!typeTouched) setType(chosen.length === 0 || chosen.every((s) => s.category === "Consultation") ? "consultation" : "procedure");
  }, [serviceIds]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (staffId && !eligibleProviders.some((p) => p.id === staffId)) setStaffId(null);
  }, [needsDoctor]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (guest) setStatus("tentative");
  }, [guest]);

  const canNext = [!!patient || (!!guest && guest.name.trim().length > 1 && guest.phone.trim().length >= 10), serviceIds.length > 0, !!slot && (!procedureOnly || !!staffId), true][step]!;

  function submit() {
    if (!slot) return;
    setError("");
    startSubmit(async () => {
      const res = await sendWithDraft(draft, () => bookAppointment({
        branchId: branch.id,
        patientId: patient?.id ?? null,
        guestName: guest?.name ?? null,
        guestPhone: guest?.phone ?? null,
        serviceIds,
        type,
        status: guest ? "tentative" : status,
        date: slot.date,
        startMinutes: slot.start,
        durationMinutes: duration,
        staffId,
        roomId,
        notes: notes.trim() || null,
        source,
        manual: slot.manual,
        procedureTask: procedureOnly,
        packageSessionId: packageSession?.id ?? null,
        billNow: billNow && !guest,
        submitKey: submitKey.get(),
      }));
      if (res?.error) setError(res.error);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-w-0 flex-col gap-5">
        <DraftNotice draft={draft} />
        {error && <FormMessage>{error}</FormMessage>}

        {step === 0 && <PatientStep branchId={branch.id} canRegister={canRegister} patient={patient} guest={guest} onPatient={(p) => (setPatient(p), setGuest(null))} onGuest={(g) => (setGuest(g), setPatient(null))} />}

        {step === 1 && (
          <Card className="p-5">
            <h2 className="eyebrow mb-3">Services</h2>
            <div className="flex flex-col gap-4">
              {[...new Set(services.map((s) => s.category))].map((cat) => (
                <fieldset key={cat}>
                  <legend className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-text-muted">{cat}</legend>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {services
                      .filter((s) => s.category === cat)
                      .map((s) => (
                        <label
                          key={s.id}
                          className={cn(
                            "flex cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-sm",
                            serviceIds.includes(s.id) ? "border-primary bg-primary-tint" : "border-border hover:border-accent",
                          )}
                        >
                          <span className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              checked={serviceIds.includes(s.id)}
                              onChange={(e) => setServiceIds((ids) => (e.target.checked ? [...ids, s.id] : ids.filter((x) => x !== s.id)))}
                              className="size-4 accent-[var(--color-primary)]"
                            />
                            {s.name}
                          </span>
                          <span className="text-xs text-text-muted tabular-nums">{s.duration} min</span>
                        </label>
                      ))}
                  </div>
                </fieldset>
              ))}
            </div>
            <div className="mt-5 grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
              <Field label="Appointment type" htmlFor="type">
                <Select id="type" value={type} onChange={(e) => (setType(e.target.value as typeof type), setTypeTouched(true))} disabled={procedureOnly}>
                  {TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Duration (minutes)" htmlFor="duration" hint="Sum of the services; adjust if needed.">
                <Input
                  id="duration"
                  type="number"
                  min={5}
                  max={960}
                  step={5}
                  value={duration}
                  onChange={(e) => (setDuration(Math.max(5, Number(e.target.value) || 5)), setDurationTouched(true), setSlot(null))}
                />
              </Field>
            </div>
          </Card>
        )}

        {step === 2 && (
          <Card className="p-5">
            <div className="mb-5 grid gap-4 sm:grid-cols-2">
              <Field
                label={procedureOnly ? "Done by" : needsDoctor ? "Doctor" : "Doctor / therapist"}
                htmlFor="staff"
                hint={procedureOnly ? "Technician, therapist or doctor. They get the task and the products to use." : "Optional. Choosing one checks their own calendar and leave."}
              >
                <Select id="staff" value={staffId ?? ""} onChange={(e) => (setStaffId(e.target.value || null), setSlot(null))}>
                  <option value="">{procedureOnly ? "Choose who will do it…" : "Any available"}</option>
                  {eligibleProviders.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {procedureOnly ? ` · ${p.roleKey === "technician" ? "Technician" : p.roleKey === "therapist" ? "Therapist" : "Doctor"}` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Room" htmlFor="room" hint="Optional. A room holds one appointment at a time.">
                <Select id="room" value={roomId ?? ""} onChange={(e) => (setRoomId(e.target.value || null), setSlot(null))}>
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
              branchId={branch.id}
              from={today}
              durationMinutes={duration}
              staffId={staffId}
              roomId={roomId}
              value={slot}
              onChange={setSlot}
              canManual={canManual}
              freeConsultationWeekday={freeConsultationWeekday}
            />
          </Card>
        )}

        {step === 3 && (
          <Card className="p-5">
            {chosen.some((s) => s.preparation) && (
              <div className="mb-4 rounded-[var(--radius-control)] border border-gold bg-surface px-4 py-3 text-sm">
                <p className="font-semibold text-text">Tell the patient how to prepare (SOP 3.3)</p>
                {chosen
                  .filter((s) => s.preparation)
                  .map((s) => (
                    <p key={s.id} className="mt-1 whitespace-pre-wrap text-text-muted">
                      <span className="font-semibold text-text">{s.name}:</span> {s.preparation}
                    </p>
                  ))}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <fieldset>
                <legend className="mb-1.5 text-[13px] font-semibold text-text">Status</legend>
                <div className="flex flex-col gap-2 text-sm">
                  {(
                    [
                      { v: "confirmed", l: "Confirmed", h: "Patient has confirmed the time" },
                      { v: "scheduled", l: "Scheduled", h: "Booked, confirmation pending" },
                      { v: "tentative", l: "Tentative hold", h: "Enquiry stage; front desk prioritises confirmed bookings" },
                    ] as const
                  ).map((o) => (
                    <label key={o.v} className={cn("flex items-start gap-2", guest && o.v !== "tentative" && "opacity-50")}>
                      <input
                        type="radio"
                        name="status"
                        checked={status === o.v}
                        disabled={!!guest && o.v !== "tentative"}
                        onChange={() => setStatus(o.v)}
                        className="mt-0.5 size-4 accent-[var(--color-primary)]"
                      />
                      <span>
                        <span className="font-semibold">{o.l}</span>
                        <span className="block text-xs text-text-muted">{o.h}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="flex flex-col gap-4">
                <Field label="Booked via" htmlFor="source">
                  <Select id="source" value={source} onChange={(e) => setSource(e.target.value as typeof source)}>
                    <option value="staff">At the desk (staff)</option>
                    <option value="phone">Phone call</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="walk_in">Walk-in</option>
                    <option value="website">Website</option>
                  </Select>
                </Field>
                <Field label="Notes" htmlFor="notes">
                  <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
                </Field>
              </div>
            </div>
            {canBill && !guest ? (
              <label className="mt-4 flex items-start gap-2 rounded-[var(--radius-control)] bg-surface-sunken px-3 py-2 text-sm">
                <input type="checkbox" checked={billNow} onChange={(e) => setBillNow(e.target.checked)} className="mt-1" />
                <span>
                  <span className="font-semibold text-text">Bill now</span>
                  <span className="block text-xs text-text-muted">After booking, open a ready invoice for these services to take payment or an advance.</span>
                </span>
              </label>
            ) : (
              <p className="mt-4 rounded-[var(--radius-control)] bg-surface-sunken px-3 py-2 text-xs text-text-muted">
                After the visit, bill it from the appointment page (&quot;Bill this visit&quot;) or from Billing.
              </p>
            )}
          </Card>
        )}

        <div className="flex justify-between gap-3">
          <Button variant="secondary" type="button" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
            Back
          </Button>
          {step < 3 ? (
            <span className="flex items-center gap-3">
              {step === 1 && !serviceIds.length && <span className="text-xs text-text-muted">Tick at least one service to continue.</span>}
              <Button type="button" onClick={() => setStep((s) => s + 1)} disabled={!canNext}>
                Continue
              </Button>
            </span>
          ) : (
            <Button type="button" onClick={submit} disabled={submitting || !slot}>
              {submitting ? "Booking…" : "Book appointment"}
            </Button>
          )}
        </div>
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
        <Card className="p-5">
          <p className="eyebrow mb-3">Booking progress</p>
          <ol className="flex flex-col gap-3">
            {STEPS.map((label, i) => (
              <li key={label} className="flex items-center gap-3 text-sm">
                <span
                  className={cn(
                    "flex size-7 items-center justify-center rounded-full text-xs font-semibold",
                    i < step ? "bg-teal text-white" : i === step ? "border-2 border-primary text-primary" : "border border-border text-text-faint",
                  )}
                >
                  {i < step ? <Check className="size-3.5" aria-hidden /> : i + 1}
                </span>
                <span className={i === step ? "font-semibold text-text" : "text-text-muted"}>{label}</span>
                {i === step && <span className="ml-auto rounded-full bg-primary-tint px-2 text-[10px] font-semibold uppercase text-peacock-deep">Current</span>}
              </li>
            ))}
          </ol>
        </Card>
        <Card className="p-5 text-sm">
          <p className="eyebrow mb-3">Summary</p>
          <dl className="flex flex-col gap-2">
            <Row k="Branch" v={`${branch.name} (${branch.code})`} />
            <Row k="Patient" v={patient ? `${patient.name} · ${patient.code}` : guest ? `${guest.name} (enquiry)` : "—"} />
            <Row k="Services" v={chosen.map((s) => s.name).join(", ") || "—"} />
            <Row k="Duration" v={`${duration} min`} />
            <Row k="Doctor" v={providers.find((p) => p.id === staffId)?.name ?? "Any"} />
            <Row k="Room" v={rooms.find((r) => r.id === roomId)?.name ?? "—"} />
            <Row
              k="When"
              v={
                slot
                  ? `${new Date(`${slot.date}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}, ${formatSlotTime(slot.start)}${slot.manual ? " (manual)" : ""}`
                  : "—"
              }
            />
          </dl>
        </Card>
      </aside>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-text-muted">{k}</dt>
      <dd className="text-right font-semibold text-text">{v}</dd>
    </div>
  );
}

function PatientStep({
  branchId,
  canRegister,
  patient,
  guest,
  onPatient,
  onGuest,
}: {
  branchId: string;
  canRegister: boolean;
  patient: PatientPick | null;
  guest: { name: string; phone: string } | null;
  onPatient: (p: PatientPick) => void;
  onGuest: (g: { name: string; phone: string } | null) => void;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PatientPick[]>([]);
  const [mode, setMode] = useState<"search" | "new" | "guest">(guest ? "guest" : "search");
  const [searching, startSearch] = useTransition();
  const [registering, startRegister] = useTransition();
  const [regError, setRegError] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", gender: "" });

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return setResults([]);
    const t = setTimeout(() => startSearch(async () => setResults(await searchPatients(term))), 250);
    return () => clearTimeout(t);
  }, [q]);

  const tabs = useMemo(
    () => [
      { k: "search" as const, l: "Find patient" },
      ...(canRegister ? [{ k: "new" as const, l: "New patient" }] : []),
      { k: "guest" as const, l: "Enquiry hold" },
    ],
    [canRegister],
  );

  return (
    <Card className="p-5">
      <div className="mb-4 flex gap-1 rounded-full bg-surface-sunken p-1 text-sm" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.k}
            type="button"
            role="tab"
            aria-selected={mode === t.k}
            onClick={() => (setMode(t.k), t.k !== "guest" && onGuest(null))}
            className={cn("flex-1 rounded-full px-3 py-1.5 font-semibold", mode === t.k ? "bg-surface text-text shadow-sm" : "text-text-muted")}
          >
            {t.l}
          </button>
        ))}
      </div>

      {patient && (
        <div className="mb-4 flex items-center justify-between rounded-[var(--radius-control)] border border-primary bg-primary-tint px-3 py-2 text-sm">
          <span>
            <span className="font-semibold">{patient.name}</span> <span className="font-mono text-xs text-text-muted">{patient.code}</span>
          </span>
          <span className="tabular-nums text-text-muted">{formatPhone(patient.phone)}</span>
        </div>
      )}

      {mode === "search" && (
        <div>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
            <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, mobile or MAY- code" className="pl-9" aria-label="Search patients" />
          </div>
          <ul className={cn("mt-3 divide-y divide-border rounded-[var(--radius-control)] border border-border", results.length === 0 && "hidden")}>
            {results.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onPatient(r)} className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm hover:bg-shell">
                  <span>
                    <span className="font-semibold">{r.name}</span> <span className="font-mono text-xs text-text-muted">{r.code}</span>
                  </span>
                  <span className="tabular-nums text-text-muted">{formatPhone(r.phone)}</span>
                </button>
              </li>
            ))}
          </ul>
          {q.trim().length >= 2 && !searching && results.length === 0 && <p className="mt-3 text-sm text-text-muted">No match. Register them as a new patient.</p>}
        </div>
      )}

      {mode === "new" && (
        <div className="flex flex-col gap-3">
          {regError && <FormMessage>{regError}</FormMessage>}
          <div className="grid gap-3 sm:grid-cols-[2fr_1.4fr_1fr]">
            <Field label="Full name" htmlFor="np-name" required>
              <Input id="np-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Mobile" htmlFor="np-phone" required>
              <Input id="np-phone" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label="Gender" htmlFor="np-gender">
              <Select id="np-gender" value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="">—</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
              </Select>
            </Field>
          </div>
          <Button
            type="button"
            variant="secondary"
            className="self-start"
            disabled={registering}
            onClick={() =>
              startRegister(async () => {
                setRegError("");
                const r = await quickRegisterPatient({ branchId, ...form });
                if (r.error) setRegError(r.error);
                else if (r.patient) onPatient(r.patient);
              })
            }
          >
            <UserPlus className="size-4" aria-hidden /> {registering ? "Registering…" : "Register & select"}
          </Button>
          <p className="text-xs text-text-muted">Gets a patient number straight away. Complete the full profile later from Patients.</p>
        </div>
      )}

      {mode === "guest" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" htmlFor="g-name" required>
            <Input id="g-name" value={guest?.name ?? ""} onChange={(e) => onGuest({ name: e.target.value, phone: guest?.phone ?? "" })} />
          </Field>
          <Field label="Mobile" htmlFor="g-phone" required hint="Held as a tentative slot until they register.">
            <Input id="g-phone" inputMode="tel" value={guest?.phone ?? ""} onChange={(e) => onGuest({ name: guest?.name ?? "", phone: e.target.value })} />
          </Field>
        </div>
      )}
    </Card>
  );
}
