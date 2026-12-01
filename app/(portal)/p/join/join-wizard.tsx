"use client";

import { useActionState, useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { Chips, GENDER_OPTIONS, HealthFields, type FormValues } from "@/components/portal/health-fields";
import { OTP_LENGTH } from "@/lib/integrations/otp-length";
import { healthErrors, SIGNUP_STEP_OF } from "@/lib/portal-health";
import { cn } from "@/lib/utils";
import { joinCreate, joinSendCode, joinVerify, type JoinState } from "./actions";

type Branch = { id: string; name: string };
const STEPS = [
  { key: "phone", label: "Mobile" },
  { key: "about", label: "About you" },
  { key: "health", label: "Health" },
  { key: "finish", label: "Finish" },
] as const;
type DetailStep = "about" | "health" | "finish";
const SOURCES = ["Walk-in", "Instagram", "Google", "Friend or family", "Website", "Justdial", "Other"];

/** Phone → code (server state), then three short client steps submitted once at the end. */
export function JoinWizard({ branches, defaultBranch, privacyNote, initial }: { branches: Branch[]; defaultBranch: string | null; privacyNote: string; initial?: JoinState }) {
  const [otp, otpAction, otpPending] = useActionState<JoinState, FormData>(async (prev, fd) => (fd.get("intent") === "verify" ? joinVerify(prev, fd) : joinSendCode(prev, fd)), initial ?? { step: "phone" });
  const [detail, setDetail] = useState<DetailStep>("about");
  const [v, setV] = useState<FormValues>({ registered_branch_id: defaultBranch ?? (branches.length === 1 ? branches[0]!.id : ""), source: defaultBranch ? "Walk-in" : "" });
  const [err, setErr] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const set = (k: string, val: string) => {
    setV((x) => ({ ...x, [k]: val }));
    setErr((e) => (e[k] ? { ...e, [k]: "" } : e));
  };

  const current = otp.step === "details" ? detail : "phone";
  const stepIndex = STEPS.findIndex((s) => s.key === current);

  const aboutErrors = () => {
    const e: Record<string, string> = {};
    if ((v.full_name ?? "").trim().length < 2) e.full_name = "Enter your full name.";
    if (!v.gender) e.gender = "Choose your gender.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date_of_birth ?? "")) e.date_of_birth = "Enter your date of birth.";
    if (!v.registered_branch_id) e.registered_branch_id = "Choose your clinic.";
    if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) e.email = "Enter a valid email address.";
    if (v.postal_code && !/^\d{6}$/.test(v.postal_code)) e.postal_code = "PIN code is 6 digits.";
    return e;
  };
  const next = (from: DetailStep) => {
    const e = from === "about" ? aboutErrors() : healthErrors(v);
    if (Object.values(e).some(Boolean)) {
      setErr(e);
      return;
    }
    setErr({});
    setDetail(from === "about" ? "health" : "finish");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const submit = () => {
    if (v.privacy !== "on") {
      setErr({ privacy: "Please accept the privacy notice to continue." });
      return;
    }
    setFormError(null);
    startSaving(async () => {
      const r = await joinCreate(v);
      if (r?.fieldErrors) {
        setErr(r.fieldErrors);
        const first = Object.keys(r.fieldErrors).map((k) => SIGNUP_STEP_OF[k]).find(Boolean);
        if (first) setDetail(first);
      }
      if (r?.error) setFormError(r.error);
    });
  };

  return (
    <div className="flex flex-col gap-5">
      <ol className="grid grid-cols-4 gap-1.5" aria-label="Sign-up steps">
        {STEPS.map((s, i) => (
          <li key={s.key} className="flex flex-col gap-1.5" aria-current={i === stepIndex ? "step" : undefined}>
            <span className={cn("h-1.5 rounded-full", i <= stepIndex ? "bg-primary" : "bg-surface-sunken")} />
            <span className={cn("flex items-center gap-1 text-[11px] font-semibold", i === stepIndex ? "text-primary" : "text-text-muted")}>
              {i < stepIndex && <Check className="size-3" aria-hidden />}
              {s.label}
            </span>
          </li>
        ))}
      </ol>

      {otp.step !== "details" && (
        <form action={otpAction} className="flex flex-col gap-4" noValidate>
          {otp.error ? <FormMessage>{otp.error}</FormMessage> : otp.notice && <FormMessage tone="success">{otp.notice}</FormMessage>}
          {/* Honeypot: hidden from people and screen readers. */}
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" />
          {otp.step === "phone" ? (
            <>
              <Field label="Your mobile number" htmlFor="phone" required hint="We'll send a one-time code by SMS to confirm it's you.">
                <Input id="phone" name="phone" inputMode="tel" autoComplete="tel-national" placeholder="98765 43210" defaultValue={otp.phone} className="text-lg tabular-nums" required autoFocus />
              </Field>
              <Button type="submit" name="intent" value="send" pending={otpPending} className="w-full">
                {otpPending ? "Sending…" : "Send code"}
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm text-text-muted">
                Code sent to <span className="font-semibold tabular-nums text-text">{otp.masked}</span>
              </p>
              <Field label="One-time code" htmlFor="code" required>
                <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" maxLength={OTP_LENGTH} placeholder={"•".repeat(OTP_LENGTH)} className="text-center text-xl tracking-[0.5em] tabular-nums" required autoFocus />
              </Field>
              <Button type="submit" name="intent" value="verify" pending={otpPending} className="w-full">
                {otpPending ? "Checking…" : "Verify"}
              </Button>
              <div className="flex justify-between text-sm">
                <button type="submit" name="intent" value="send" formNoValidate className="font-semibold text-primary hover:underline" disabled={otpPending}>
                  Resend code
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {otp.step === "details" && (
        <div className="flex flex-col gap-5">
          {formError && <FormMessage>{formError}</FormMessage>}
          <p className="rounded-[var(--radius-control)] bg-status-completed-tint px-3.5 py-2 text-sm text-status-completed">
            <Check className="mr-1 inline size-4" aria-hidden /> Mobile {otp.masked} confirmed.
          </p>

          {detail === "about" && (
            <>
              <Field label="Full name" htmlFor="full_name" required error={err.full_name}>
                <Input id="full_name" autoComplete="name" value={v.full_name ?? ""} onChange={(e) => set("full_name", e.target.value)} className="text-base" autoFocus />
              </Field>
              <Chips name="gender" label="Gender" value={v.gender} onChange={(x) => set("gender", x)} options={GENDER_OPTIONS} error={err.gender} />
              <Field label="Date of birth" htmlFor="date_of_birth" required error={err.date_of_birth}>
                <Input id="date_of_birth" type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} min="1900-01-01" value={v.date_of_birth ?? ""} onChange={(e) => set("date_of_birth", e.target.value)} className="text-base" />
              </Field>
              {branches.length > 1 && (
                <Field label="Your clinic" htmlFor="registered_branch_id" required error={err.registered_branch_id}>
                  <Select id="registered_branch_id" value={v.registered_branch_id ?? ""} onChange={(e) => set("registered_branch_id", e.target.value)} className="text-base">
                    <option value="">Choose…</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              )}
              <Field label="Email" htmlFor="email" hint="Optional. For invoices and reports." error={err.email}>
                <Input id="email" type="email" inputMode="email" autoComplete="email" value={v.email ?? ""} onChange={(e) => set("email", e.target.value)} className="text-base" />
              </Field>
              <details className="rounded-[var(--radius-control)] border border-border px-3.5 py-2.5">
                <summary className="cursor-pointer text-sm font-semibold">Address (optional)</summary>
                <div className="mt-3 flex flex-col gap-3">
                  <Field label="House, street, area" htmlFor="address_line" error={err.address_line}>
                    <Input id="address_line" autoComplete="street-address" value={v.address_line ?? ""} onChange={(e) => set("address_line", e.target.value)} className="text-base" />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="City" htmlFor="city" error={err.city}>
                      <Input id="city" autoComplete="address-level2" value={v.city ?? ""} onChange={(e) => set("city", e.target.value)} className="text-base" />
                    </Field>
                    <Field label="PIN code" htmlFor="postal_code" error={err.postal_code}>
                      <Input id="postal_code" inputMode="numeric" autoComplete="postal-code" maxLength={6} value={v.postal_code ?? ""} onChange={(e) => set("postal_code", e.target.value.replace(/\D/g, ""))} className="text-base tabular-nums" />
                    </Field>
                  </div>
                </div>
              </details>
              <Field label="How did you hear about us?" htmlFor="source">
                <Select id="source" value={v.source ?? ""} onChange={(e) => set("source", e.target.value)} className="text-base">
                  <option value="">Choose…</option>
                  {SOURCES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </Field>
              <Button type="button" onClick={() => next("about")} className="w-full">
                Next: health details
              </Button>
            </>
          )}

          {detail === "health" && (
            <>
              <p className="text-sm text-text-muted">This helps the doctor treat you safely. Only the clinic&apos;s medical team sees it.</p>
              <HealthFields v={v} set={set} err={err} />
              <div className="grid grid-cols-[auto_1fr] gap-3">
                <Button type="button" variant="secondary" onClick={() => setDetail("about")}>
                  Back
                </Button>
                <Button type="button" onClick={() => next("health")}>
                  Next
                </Button>
              </div>
            </>
          )}

          {detail === "finish" && (
            <>
              <div className="rounded-[var(--radius-control)] border border-border bg-surface-sunken p-4 text-sm">
                <p className="font-semibold">{v.full_name}</p>
                <p className="text-text-muted">
                  {GENDER_OPTIONS.find((g) => g.value === v.gender)?.label} · born {v.date_of_birth ? new Date(`${v.date_of_birth}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : ""}
                  {branches.length > 1 ? ` · ${branches.find((b) => b.id === v.registered_branch_id)?.name ?? ""}` : ""}
                </p>
                <button type="button" onClick={() => setDetail("about")} className="mt-1 text-xs font-semibold text-primary hover:underline">
                  Change
                </button>
              </div>
              <p className="text-xs leading-relaxed text-text-muted">{privacyNote}</p>
              <label className={cn("flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border p-3.5 text-sm", err.privacy ? "border-destructive" : "border-border")}>
                <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--color-primary)]" checked={v.privacy === "on"} onChange={(e) => set("privacy", e.target.checked ? "on" : "")} />
                <span>I agree to the clinic keeping my details and health information to provide my care, as described above.</span>
              </label>
              {err.privacy && (
                <p className="-mt-3 text-xs text-destructive" role="alert">
                  {err.privacy}
                </p>
              )}
              <div className="grid grid-cols-[auto_1fr] gap-3">
                <Button type="button" variant="secondary" onClick={() => setDetail("health")} disabled={saving}>
                  Back
                </Button>
                <Button type="button" onClick={submit} pending={saving}>
                  {saving ? "Creating your account…" : "Create account & book"}
                </Button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
