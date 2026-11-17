"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import type { LoginState } from "./schema";

export function CreateLoginForm({
  action,
  defaultEmail,
}: {
  action: (state: LoginState, formData: FormData) => Promise<LoginState>;
  defaultEmail: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});

  if (state.created) {
    return (
      <div className="flex flex-col gap-3">
        <FormMessage tone="success">Login created. Share these details privately; this password is shown only once.</FormMessage>
        <dl className="grid gap-2 rounded-[var(--radius-control)] bg-surface-sunken p-4 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-text-muted">Email</dt>
            <dd className="font-mono">{state.created.email}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-text-muted">Temporary password</dt>
            <dd className="font-mono font-semibold">{state.created.password}</dd>
          </div>
        </dl>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-3" noValidate>
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <Field label="Login email" htmlFor="login-email" hint="A temporary password is generated and shown once.">
        <Input id="login-email" name="email" type="email" defaultValue={defaultEmail} />
      </Field>
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? "Creating…" : "Create login"}
      </Button>
    </form>
  );
}
