"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { OTP_LENGTH } from "@/lib/integrations/otp-length";
import { portalLogin, type PortalLoginState } from "./actions";

/** `initial`: the code step when a code is already on its way (e.g. the page was reloaded after "Send code"). */
export function PortalLoginForm({ initial }: { initial?: PortalLoginState }) {
  const [state, action, pending] = useActionState<PortalLoginState, FormData>(portalLogin, initial ?? { step: "identify", channel: "SMS" });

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
        <Button type="submit" name="intent" value="verify" pending={pending} className="mt-1 w-full">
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
      <Button type="submit" name="intent" value="send" pending={pending} className="mt-1 w-full">
        {pending ? "Sending…" : "Send code by SMS"}
      </Button>
      <p className="text-xs text-text-muted">Use the mobile number you gave at the clinic&apos;s reception.</p>
    </form>
  );
}
