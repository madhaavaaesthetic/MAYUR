"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { OTP_LENGTH } from "@/lib/integrations/otp-length";
import { portalLogin, type PortalLoginState } from "./actions";

export function PortalLoginForm() {
  const [state, action, pending] = useActionState<PortalLoginState, FormData>(portalLogin, { step: "identify", channel: "SMS" });

  if (state.step === "code") {
    return (
      <form action={action} className="flex flex-col gap-4" noValidate>
        {state.error ? <FormMessage>{state.error}</FormMessage> : state.notice && <FormMessage tone="success">{state.notice}</FormMessage>}
        <p className="text-sm text-text-muted">
          Code for <span className="font-semibold tabular-nums text-text">{state.masked}</span>
        </p>
        <Field label="One-time code" htmlFor="code" required>
          <Input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={OTP_LENGTH}
            placeholder={"•".repeat(OTP_LENGTH)}
            className="text-center text-xl tracking-[0.5em] tabular-nums"
            required
            autoFocus
          />
        </Field>
        <Button type="submit" name="intent" value="verify" disabled={pending} className="mt-1 w-full">
          {pending ? "Checking…" : "Verify & open my record"}
        </Button>
        <div className="flex items-center justify-between text-sm">
          <button type="submit" name="intent" value="change" className="font-semibold text-peacock hover:underline" formNoValidate>
            Change number
          </button>
          <button type="submit" name="intent" value="resend" className="font-semibold text-peacock hover:underline" formNoValidate disabled={pending}>
            Resend code
          </button>
        </div>
      </form>
    );
  }

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <Field label="Mobile number or patient ID" htmlFor="identifier" required>
        <Input
          id="identifier"
          name="identifier"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="98765 43210"
          defaultValue={state.identifier}
          required
          autoFocus
        />
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-semibold text-text">Send the code by</legend>
        <div className="grid grid-cols-2 gap-2">
          {(["SMS", "WHATSAPP"] as const).map((c) => (
            <label
              key={c}
              className="flex cursor-pointer items-center justify-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm font-semibold text-text has-[:checked]:border-peacock has-[:checked]:bg-[#E3EEF9] has-[:checked]:text-peacock-deep"
            >
              <input type="radio" name="channel" value={c} defaultChecked={(state.channel ?? "SMS") === c} className="sr-only" />
              {c === "SMS" ? "SMS" : "WhatsApp"}
            </label>
          ))}
        </div>
      </fieldset>
      <Button type="submit" name="intent" value="send" disabled={pending} className="mt-1 w-full">
        {pending ? "Sending…" : "Send code"}
      </Button>
      <p className="text-xs text-text-muted">Use the mobile number you gave at the clinic&apos;s reception.</p>
    </form>
  );
}
