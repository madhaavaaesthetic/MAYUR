"use client";

import Link from "@/components/ui/link";
import { useActionState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import type { StaffFormState } from "./schema";

type Option = { id: string; label: string };

export function StaffForm({
  action,
  initial,
  roles,
  branches,
  submitLabel,
  cancelHref,
}: {
  action: (state: StaffFormState, formData: FormData) => Promise<StaffFormState>;
  initial?: Record<string, string | string[]>;
  roles: Option[];
  branches: Option[];
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, { values: initial });
  const v = state.values ?? initial ?? {};
  const err = state.fieldErrors ?? {};
  const str = (k: string) => (typeof v[k] === "string" ? (v[k] as string) : "");
  const extra = new Set(Array.isArray(v.extra_branch_ids) ? v.extra_branch_ids : []);

  return (
    <form action={formAction} noValidate className="flex flex-col gap-6">
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <Card className="p-5 md:p-6">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Full name" htmlFor="full_name" required error={err.full_name}>
            <Input id="full_name" name="full_name" defaultValue={str("full_name")} aria-invalid={!!err.full_name} />
          </Field>
          <Field label="Role" htmlFor="role_key" required error={err.role_key}>
            <Select id="role_key" name="role_key" defaultValue={str("role_key")}>
              <option value="">Choose…</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Specialization / title" htmlFor="specialization" hint="e.g. Dermatologist (MD), Laser therapist" error={err.specialization}>
            <Input id="specialization" name="specialization" defaultValue={str("specialization")} />
          </Field>
          <Field label="Registration no." htmlFor="registration_no" hint="Medical council registration, for doctors" error={err.registration_no}>
            <Input id="registration_no" name="registration_no" defaultValue={str("registration_no")} />
          </Field>
          <Field label="Mobile" htmlFor="phone" error={err.phone}>
            <Input id="phone" name="phone" inputMode="tel" defaultValue={str("phone").replace(/^\+91/, "")} aria-invalid={!!err.phone} />
          </Field>
          <Field label="Email" htmlFor="email" error={err.email}>
            <Input id="email" name="email" type="email" defaultValue={str("email")} aria-invalid={!!err.email} />
          </Field>
        </div>
      </Card>

      <Card className="p-5 md:p-6">
        <h2 className="eyebrow mb-4">Branches</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Home branch" htmlFor="home_branch_id" required error={err.home_branch_id}>
            <Select id="home_branch_id" name="home_branch_id" defaultValue={str("home_branch_id")}>
              <option value="">Choose…</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </Select>
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-semibold text-text">Also works at</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {branches.map((b) => (
                <label key={b.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="extra_branch_ids" value={b.id} defaultChecked={extra.has(b.id)} className="size-4 accent-[var(--color-primary)]" />
                  {b.label}
                </label>
              ))}
            </div>
            {err.extra_branch_ids && <p className="mt-1 text-xs text-destructive">{err.extra_branch_ids}</p>}
          </fieldset>
        </div>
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
