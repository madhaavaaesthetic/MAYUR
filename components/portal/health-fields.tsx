"use client";

import { Field, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";

export type FormValues = Record<string, string>;

const LISTS = [
  ["mh_conditions", "Medical conditions", "Diabetes, thyroid, PCOS, blood pressure, keloids, epilepsy…"],
  ["mh_allergies", "Allergies", "Medicines, latex, anaesthetic, foods, cosmetics…"],
  ["mh_medications", "Medicines you take", "Including acne tablets (isotretinoin), blood thinners, steroids, supplements…"],
] as const;

/** Big tap-friendly choice chips (radio semantics). */
export function Chips({
  name,
  value,
  onChange,
  options,
  label,
  error,
}: {
  name: string;
  value: string | undefined;
  onChange: (v: string) => void;
  options: readonly { value: string; label: string }[];
  label: string;
  error?: string;
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-[13px] font-semibold text-text">
        {label} <span className="text-destructive">*</span>
      </legend>
      <div className="flex flex-wrap gap-2" role="radiogroup">
        {options.map((o) => (
          <label
            key={o.value}
            className={cn(
              "cursor-pointer rounded-full border px-4 py-2 text-sm font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40",
              value === o.value ? "border-primary bg-primary text-white" : "border-border bg-surface text-text hover:border-primary",
            )}
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Medical history in the patient's words: each list is written or ticked "None". */
export function HealthFields({ v, set, err }: { v: FormValues; set: (k: string, val: string) => void; err: Record<string, string> }) {
  return (
    <div className="flex flex-col gap-5">
      {LISTS.map(([key, label, hint]) => {
        const none = v[`${key}_none`] === "on";
        return (
          <div key={key} className="flex flex-col gap-2">
            <Field label={label} htmlFor={key} required error={err[key]} hint={none ? undefined : hint}>
              <Textarea id={key} name={key} rows={2} value={none ? "" : (v[key] ?? "")} disabled={none} onChange={(e) => set(key, e.target.value)} placeholder={none ? "None" : "Write here"} className="text-base" />
            </Field>
            <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-full border border-border bg-surface px-3.5 py-1.5 text-sm font-semibold has-[:checked]:border-primary has-[:checked]:bg-primary-tint">
              <input
                type="checkbox"
                className="size-4 accent-[var(--color-primary)]"
                checked={none}
                onChange={(e) => {
                  set(`${key}_none`, e.target.checked ? "on" : "");
                  if (e.target.checked) set(key, "");
                }}
              />
              None
            </label>
          </div>
        );
      })}
      {v.gender === "female" && (
        <Chips
          name="mh_pregnancy"
          label="Are you pregnant or breast-feeding?"
          value={v.mh_pregnancy}
          onChange={(x) => set("mh_pregnancy", x)}
          error={err.mh_pregnancy}
          options={[
            { value: "no", label: "No" },
            { value: "pregnant", label: "Pregnant" },
            { value: "breastfeeding", label: "Breast-feeding" },
          ]}
        />
      )}
      <Field label="Anything else the doctor should know?" htmlFor="mh_notes" hint="Earlier treatments or surgeries, skin reactions, what you'd like help with." error={err.mh_notes}>
        <Textarea id="mh_notes" name="mh_notes" rows={2} value={v.mh_notes ?? ""} onChange={(e) => set("mh_notes", e.target.value)} className="text-base" />
      </Field>
    </div>
  );
}

export const GENDER_OPTIONS = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
  { value: "undisclosed", label: "Prefer not to say" },
] as const;
