"use client";

import Link from "next/link";
import { useActionState } from "react";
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

  return (
    <form action={formAction} noValidate className="flex flex-col gap-6">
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
            hint={phoneLocked ? "Locked: this is the patient's portal login. A manager can change it." : "Used for the patient's portal login (OTP) and WhatsApp."}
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
            <Field label="Gender" htmlFor="gender" error={err.gender}>
              <Select id="gender" name="gender" defaultValue={v.gender ?? ""}>
                <option value="">—</option>
                {GENDERS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Date of birth" htmlFor="date_of_birth" error={err.date_of_birth}>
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
          <Field label="How did they hear about us?" htmlFor="source" error={err.source}>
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
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
