"use client";

import Link from "@/components/ui/link";
import { useActionState, useEffect, useMemo, useRef } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { GENDERS, PATIENT_SOURCES, type PatientFormState } from "./schema";

type Option = { id: string; label: string };

export function PatientForm({
  action,
  initial,
  branches,
  doctors,
  defaultBranchId,
  phoneLocked,
  submitLabel,
  cancelHref,
}: {
  action: (state: PatientFormState, formData: FormData) => Promise<PatientFormState>;
  initial?: Record<string, string>;
  branches?: Option[];
  doctors: Option[];
  defaultBranchId?: string;
  phoneLocked?: boolean;
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, { values: initial });
  const v = state.values ?? initial ?? {};
  const err = state.fieldErrors ?? {};
  const errorCount = Object.keys(err).length;
  // Remount after every answer from the server: React only applies a <select>'s defaultValue on mount, so
  // without this a failed save reset "Registering branch" (and the other dropdowns) to the first option.
  const attempts = useRef(0);
  const formKey = useMemo(() => ++attempts.current, [state]);

  // After a failed save, bring the first field that needs attention into view.
  useEffect(() => {
    if (!errorCount) return;
    const field = document.querySelector<HTMLElement>("form p[role='alert']")?.parentElement;
    field?.scrollIntoView({ behavior: "smooth", block: "center" });
    field?.querySelector<HTMLElement>("input, select, textarea")?.focus({ preventScroll: true });
  }, [state, errorCount]);

  return (
    <form key={formKey} action={formAction} noValidate className="flex flex-col gap-6">
      {errorCount > 0 && (
        <FormMessage>
          Please fix the {errorCount} {errorCount === 1 ? "field" : "fields"} marked in red below, then save again.
        </FormMessage>
      )}
      {state.error && (
        <FormMessage>
          {state.error}{" "}
          {state.existing && (
            <Link href={`/patients/${state.existing.id}`} className="font-semibold underline">
              Open {state.existing.name} ({state.existing.code})
            </Link>
          )}
        </FormMessage>
      )}

      <Card className="p-5 md:p-6">
        <h2 className="eyebrow mb-4">Identity</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Full name" htmlFor="full_name" required error={err.full_name}>
            <Input id="full_name" name="full_name" defaultValue={v.full_name} autoComplete="off" aria-invalid={!!err.full_name} />
          </Field>
          <Field
            label="Mobile number"
            htmlFor="phone"
            required
            error={err.phone}
            hint={phoneLocked ? "Locked: this is the patient's portal login. A manager can change it." : "Used for the patient's portal login (OTP by SMS)."}
          >
            <Input
              id="phone"
              name="phone"
              inputMode="tel"
              placeholder="98765 43210"
              defaultValue={v.phone}
              readOnly={phoneLocked}
              aria-invalid={!!err.phone}
            />
          </Field>
          <Field label="Email" htmlFor="email" error={err.email}>
            <Input id="email" name="email" type="email" defaultValue={v.email} aria-invalid={!!err.email} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Gender" htmlFor="gender" required error={err.gender}>
              <Select id="gender" name="gender" defaultValue={v.gender ?? ""}>
                <option value="">—</option>
                {GENDERS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Date of birth" htmlFor="date_of_birth" required error={err.date_of_birth}>
              <Input id="date_of_birth" name="date_of_birth" type="date" defaultValue={v.date_of_birth} />
            </Field>
          </div>
          <Field label="Profession" htmlFor="profession" error={err.profession}>
            <Input id="profession" name="profession" defaultValue={v.profession} />
          </Field>
          <Field label="Tags" htmlFor="tags" hint="Comma-separated, e.g. VIP, PCOS" error={err.tags}>
            <Input id="tags" name="tags" defaultValue={v.tags} />
          </Field>
        </div>
      </Card>

      <Card className="p-5 md:p-6">
        <h2 className="eyebrow mb-4">Clinic</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {branches && (
            <Field label="Registering branch" htmlFor="registered_branch_id" required error={err.registered_branch_id} hint="Sets the patient number prefix, e.g. MAY-BAM-00001.">
              <Select id="registered_branch_id" name="registered_branch_id" defaultValue={v.registered_branch_id ?? defaultBranchId}>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Assigned doctor" htmlFor="assigned_doctor_id" error={err.assigned_doctor_id}>
            <Select id="assigned_doctor_id" name="assigned_doctor_id" defaultValue={v.assigned_doctor_id ?? ""}>
              <option value="">Not assigned</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="How did they hear about us?" htmlFor="source" required error={err.source}>
            <Select id="source" name="source" defaultValue={v.source ?? ""}>
              <option value="">—</option>
              {PATIENT_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Referred by" htmlFor="referred_by" error={err.referred_by}>
            <Input id="referred_by" name="referred_by" defaultValue={v.referred_by} />
          </Field>
        </div>
      </Card>

      <Card className="p-5 md:p-6">
        <h2 className="eyebrow mb-1">Medical history</h2>
        <p className="mb-4 text-xs text-text-muted">Required before the first visit (Receptionist SOP 3.4). Write what the patient tells you, or tick &quot;None&quot;. The doctor reviews it at consultation.</p>
        <div className="grid gap-4 md:grid-cols-3">
          {(
            [
              ["mh_conditions", "Known medical conditions", "Diabetes, thyroid, PCOS, BP, keloids, epilepsy…"],
              ["mh_allergies", "Allergies", "Medicines, latex, anaesthetics, foods, cosmetics…"],
              ["mh_medications", "Current medications", "Including isotretinoin, blood thinners, steroids, supplements…"],
            ] as const
          ).map(([key, label, hint]) => (
            <Field key={key} label={label} htmlFor={key} required hint={hint} error={err[key]}>
              <Textarea id={key} name={key} rows={3} defaultValue={v[key]} aria-invalid={!!err[key]} />
              <label className="mt-1 flex items-center gap-2 text-xs">
                <input type="checkbox" name={`${key}_none`} defaultChecked={v[`${key}_none`] === "on"} /> None
              </label>
            </Field>
          ))}
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-[1fr_2fr]">
          <Field label="Pregnancy / breast-feeding" htmlFor="mh_pregnancy" hint="Required for female patients." error={err.mh_pregnancy}>
            <Select id="mh_pregnancy" name="mh_pregnancy" defaultValue={v.mh_pregnancy ?? ""}>
              <option value="">—</option>
              <option value="no">Neither</option>
              <option value="pregnant">Pregnant</option>
              <option value="breastfeeding">Breast-feeding</option>
            </Select>
          </Field>
          <Field label="Other history" htmlFor="mh_notes" hint="Previous treatments, surgeries, skin reactions." error={err.mh_notes}>
            <Input id="mh_notes" name="mh_notes" defaultValue={v.mh_notes} />
          </Field>
        </div>
      </Card>

      <Card className="p-5 md:p-6">
        <h2 className="eyebrow mb-4">Address &amp; notes</h2>
        <div className="grid gap-4 md:grid-cols-[2fr_1fr_1fr]">
          <Field label="Address" htmlFor="address_line" error={err.address_line}>
            <Input id="address_line" name="address_line" defaultValue={v.address_line} />
          </Field>
          <Field label="City" htmlFor="city" error={err.city}>
            <Input id="city" name="city" defaultValue={v.city} />
          </Field>
          <Field label="PIN code" htmlFor="postal_code" error={err.postal_code}>
            <Input id="postal_code" name="postal_code" inputMode="numeric" defaultValue={v.postal_code} aria-invalid={!!err.postal_code} />
          </Field>
        </div>
        <Field label="Notes" htmlFor="notes" className="mt-4" error={err.notes}>
          <Textarea id="notes" name="notes" defaultValue={v.notes} />
        </Field>
      </Card>

      <div className="flex justify-end gap-3">
        <Link href={cancelHref} className={buttonClass("secondary")}>
          Cancel
        </Link>
        <Button type="submit" pending={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
