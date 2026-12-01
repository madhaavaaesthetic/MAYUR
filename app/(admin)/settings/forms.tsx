"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import type { FormState } from "./actions";

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

function Status({ state }: { state: FormState }) {
  if (state.error) return <FormMessage>{state.error}</FormMessage>;
  if (state.ok) return <FormMessage tone="success">{state.ok}</FormMessage>;
  return null;
}

export function BranchDetailsForm({ action, initial }: { action: Action; initial: Record<string, string> }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-col gap-4 p-5" noValidate>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Branch name" htmlFor="name" required>
          <Input id="name" name="name" defaultValue={initial.name} />
        </Field>
        <Field label="GSTIN" htmlFor="gstin" hint="Decides CGST + SGST vs IGST on invoices.">
          <Input id="gstin" name="gstin" defaultValue={initial.gstin} className="uppercase" maxLength={15} />
        </Field>
        <Field label="Phone" htmlFor="phone">
          <Input id="phone" name="phone" inputMode="tel" defaultValue={initial.phone} />
        </Field>
        <Field label="Email" htmlFor="email">
          <Input id="email" name="email" type="email" defaultValue={initial.email} />
        </Field>
        <Field label="Invoice prefix" htmlFor="invoice_prefix" required hint="Invoice numbers look like MAY/BAM/26-27/0001.">
          <Input id="invoice_prefix" name="invoice_prefix" defaultValue={initial.invoice_prefix} className="uppercase" />
        </Field>
        <Field label="Address" htmlFor="line1">
          <Input id="line1" name="line1" defaultValue={initial.line1} />
        </Field>
        <Field label="Locality" htmlFor="locality">
          <Input id="locality" name="locality" defaultValue={initial.locality} />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="City" htmlFor="city">
            <Input id="city" name="city" defaultValue={initial.city} />
          </Field>
          <Field label="State" htmlFor="state">
            <Input id="state" name="state" defaultValue={initial.state} />
          </Field>
          <Field label="PIN" htmlFor="postal_code">
            <Input id="postal_code" name="postal_code" inputMode="numeric" defaultValue={initial.postal_code} />
          </Field>
        </div>
      </div>
      <Status state={state} />
      <Button type="submit" pending={pending} className="self-end">
        {pending ? "Saving…" : "Save details"}
      </Button>
    </form>
  );
}

export type DayHours = { closed: boolean; opens: string; closes: string; breakStart: string; breakEnd: string };
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function HoursForm({ action, initial }: { action: Action; initial: DayHours[] }) {
  const [state, formAction, pending] = useActionState(action, {});
  const [closed, setClosed] = useState(initial.map((d) => d.closed));
  // Show Monday first, the way clinic staff read a week.
  const order = [1, 2, 3, 4, 5, 6, 0];

  return (
    <form action={formAction} className="flex flex-col gap-4 p-5" noValidate>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="eyebrow !text-[11px] text-left">
              <th className="pb-2 pr-3 font-semibold">Day</th>
              <th className="pb-2 pr-3 font-semibold">Closed</th>
              <th className="pb-2 pr-3 font-semibold">Opens</th>
              <th className="pb-2 pr-3 font-semibold">Closes</th>
              <th className="pb-2 pr-3 font-semibold">Break from</th>
              <th className="pb-2 font-semibold">Break to</th>
            </tr>
          </thead>
          <tbody>
            {order.map((day) => {
              const d = initial[day]!;
              const isClosed = closed[day]!;
              return (
                <tr key={day} className="border-t border-border">
                  <td className="py-2 pr-3 font-semibold">{DAYS[day]}</td>
                  <td className="py-2 pr-3">
                    <input
                      type="checkbox"
                      name={`closed_${day}`}
                      defaultChecked={d.closed}
                      onChange={(e) => setClosed((c) => c.map((v, i) => (i === day ? e.target.checked : v)))}
                      className="size-4 accent-[var(--color-primary)]"
                      aria-label={`${DAYS[day]} closed`}
                    />
                  </td>
                  {(["opens", "closes", "breakStart", "breakEnd"] as const).map((k) => (
                    <td key={k} className="py-2 pr-3">
                      <Input
                        type="time"
                        step={900}
                        name={`${k === "breakStart" ? "break_start" : k === "breakEnd" ? "break_end" : k}_${day}`}
                        defaultValue={d[k]}
                        disabled={isClosed}
                        className="h-9 w-32"
                        aria-label={`${DAYS[day]} ${k}`}
                      />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-text-muted">Leave both break fields empty for no break that day.</p>
      <Status state={state} />
      <Button type="submit" pending={pending} className="self-end">
        {pending ? "Saving…" : "Save hours"}
      </Button>
    </form>
  );
}

export function NewBranchForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className="flex flex-col gap-3 p-5" noValidate>
      <Status state={state} />
      <div className="grid gap-3 sm:grid-cols-[120px_1fr_auto] sm:items-end">
        <Field label="Code" htmlFor="new-code">
          <Input id="new-code" name="code" maxLength={6} className="uppercase placeholder:normal-case" placeholder="e.g. PUN" />
        </Field>
        <Field label="Branch name" htmlFor="new-name">
          <Input id="new-name" name="name" placeholder="e.g. Pune Camp" />
        </Field>
        <Button type="submit" pending={pending}>
          {pending ? "Adding…" : "Add branch"}
        </Button>
      </div>
    </form>
  );
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function HrRulesForm({ action, initial, prorate }: { action: Action; initial: Record<string, number>; prorate: boolean }) {
  const [state, formAction, pending] = useActionState(action, {});
  const num = (k: string, d: number) => (typeof initial[k] === "number" ? initial[k] : d);
  return (
    <form action={formAction} className="flex flex-col gap-4 p-5" noValidate>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Leave days per year" htmlFor="hr.leave_days_per_year" hint="Casual, sick, earned and emergency leave together. Unpaid leave is not counted.">
          <Input id="hr.leave_days_per_year" name="hr.leave_days_per_year" type="number" defaultValue={num("hr.leave_days_per_year", 12)} />
        </Field>
        <Field label="Leave year starts in" htmlFor="hr.leave_year_start_month" hint="January = calendar year; April = financial year.">
          <Select id="hr.leave_year_start_month" name="hr.leave_year_start_month" defaultValue={String(num("hr.leave_year_start_month", 1))}>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Notice for planned leave (days)" htmlFor="hr.planned_leave_notice_days" hint="Sick and emergency leave need no notice.">
          <Input id="hr.planned_leave_notice_days" name="hr.planned_leave_notice_days" type="number" defaultValue={num("hr.planned_leave_notice_days", 3)} />
        </Field>
        <Field label="Report before shift (minutes)" htmlFor="hr.report_minutes_before_opening" hint="Late is counted from this time (the person's shift start, or branch opening).">
          <Input id="hr.report_minutes_before_opening" name="hr.report_minutes_before_opening" type="number" defaultValue={num("hr.report_minutes_before_opening", 10)} />
        </Field>
        <Field label="Grace (minutes)" htmlFor="hr.grace_minutes">
          <Input id="hr.grace_minutes" name="hr.grace_minutes" type="number" defaultValue={num("hr.grace_minutes", 5)} />
        </Field>
      </div>
      <label className="flex items-start gap-2 border-t border-border pt-4 text-sm">
        <input type="checkbox" name="hr.leave_prorate_joiners" defaultChecked={prorate} className="mt-1" />
        <span>
          <span className="font-semibold text-text">Pro-rate leave for people who join mid-year</span>
          <span className="block text-xs text-text-muted">Someone joining in October gets 3 months&apos; share of the yearly leave.</span>
        </span>
      </label>
      {state.error && <FormMessage>{state.error}</FormMessage>}
      {state.ok && <FormMessage tone="success">{state.ok}</FormMessage>}
      <Button type="submit" size="sm" className="self-end" pending={pending}>
        Save HR rules
      </Button>
    </form>
  );
}

export function BookingRulesForm({ action, initial, flags }: { action: Action; initial: Record<string, number>; flags: Record<string, boolean> }) {
  const [state, formAction, pending] = useActionState(action, {});
  const fields: { key: string; label: string; hint: string }[] = [
    { key: "booking.slot_minutes", label: "Slot length (minutes)", hint: "Patient portal and front-desk slot grid." },
    { key: "booking.slot_capacity", label: "Patients per slot", hint: "Website default is 2." },
    { key: "booking.days_ahead", label: "Bookable days ahead", hint: "How far ahead patients can book." },
    { key: "booking.min_notice_minutes", label: "Minimum notice (minutes)", hint: "Same-day online bookings." },
    { key: "booking.no_show_grace_minutes", label: "No-show after (minutes)", hint: "Unattended bookings become no-shows this long after their end time." },
  ];
  return (
    <form action={formAction} className="flex flex-col gap-4 p-5" noValidate>
      <div className="grid gap-4 md:grid-cols-2">
        {fields.map((f) => (
          <Field key={f.key} label={f.label} htmlFor={f.key} hint={f.hint}>
            <Input id={f.key} name={f.key} type="number" defaultValue={initial[f.key]} />
          </Field>
        ))}
        <Field label="Free consultation day" htmlFor="promo.free_consultation_weekday" hint="Shown to patients when booking.">
          <Select id="promo.free_consultation_weekday" name="promo.free_consultation_weekday" defaultValue={String(initial["promo.free_consultation_weekday"] ?? -1)}>
            <option value="-1">None</option>
            {DAYS.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex flex-col gap-2 border-t border-border pt-4 text-sm">
        <label className="flex items-start gap-2">
          <input type="checkbox" name="billing.round_to_rupee" defaultChecked={flags["billing.round_to_rupee"] ?? true} className="mt-1" />
          <span>
            <span className="font-semibold text-text">Round invoice totals to the rupee</span>
            <span className="block text-xs text-text-muted">Adds a round-off line (up to ±50 paise).</span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="packages.signoff_otp" defaultChecked={flags["packages.signoff_otp"] ?? false} className="mt-1" />
          <span>
            <span className="font-semibold text-text">Patient sign-off by OTP for package sessions</span>
            <span className="block text-xs text-text-muted">Offers an optional SMS code the patient reads out when a session is completed (uses 2Factor SMS credits).</span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="commissions.enabled" defaultChecked={flags["commissions.enabled"] ?? true} className="mt-1" />
          <span>
            <span className="font-semibold text-text">Incentive Control</span>
            <span className="block text-xs text-text-muted">Master switch for staff incentives: when off, no new incentive entries are created (rules are kept).</span>
          </span>
        </label>
      </div>
      <Status state={state} />
      <Button type="submit" pending={pending} className="self-end">
        {pending ? "Saving…" : "Save rules"}
      </Button>
    </form>
  );
}
