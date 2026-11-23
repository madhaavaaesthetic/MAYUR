"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";
import type { LoginState } from "./schema";

/** One-time view of new sign-in details (they are emailed too, and must be changed at first sign-in). */
function CredentialsShown({ created, reset }: { created: NonNullable<LoginState["created"]>; reset?: boolean }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <FormMessage tone={created.emailed ? "success" : "error"}>
        {created.emailed
          ? `${reset ? "Password reset" : "Login created"}. The sign-in details were emailed to ${created.email}.`
          : `${reset ? "Password reset" : "Login created"}, but the email couldn't be sent${created.emailError ? ` (${created.emailError})` : ""}. Share the details below privately.`}
      </FormMessage>
      <dl className="grid gap-2 rounded-[var(--radius-control)] bg-surface-sunken p-4 text-sm">
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
          <dt className="text-text-muted">Email</dt>
          <dd className="font-mono [overflow-wrap:anywhere]">{created.email}</dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <dt className="text-text-muted">Temporary password</dt>
          <dd className="flex items-center gap-2">
            <span className="font-mono text-base font-semibold tracking-wider">{created.password}</span>
            <button
              type="button"
              className="text-xs font-semibold text-primary hover:underline"
              onClick={() => {
                void navigator.clipboard?.writeText(created.password).then(() => setCopied(true));
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </dd>
        </div>
      </dl>
      <p className="text-xs text-text-muted">Shown only now. They must choose their own password the first time they sign in.</p>
      <Button type="button" variant="secondary" className="self-start" onClick={() => router.refresh()}>
        Done
      </Button>
    </div>
  );
}

export function CreateLoginForm({
  action,
  defaultEmail,
}: {
  action: (state: LoginState, formData: FormData) => Promise<LoginState>;
  defaultEmail: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});

  if (state.created) return <CredentialsShown created={state.created} />;

  return (
    <form action={formAction} className="flex flex-col gap-3" noValidate>
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <Field label="Login email" htmlFor="login-email" hint="A temporary password is generated, emailed to this address and shown here once.">
        <Input id="login-email" name="email" type="email" defaultValue={defaultEmail} />
      </Field>
      <Button type="submit" pending={pending} className="self-start">
        {pending ? "Creating…" : "Create login"}
      </Button>
    </form>
  );
}

/** Issue a new temporary password (emailed; must be changed at the next sign-in). */
export function ResetPasswordButton({ action, name }: { action: () => Promise<LoginState>; name: string }) {
  const [state, setState] = useState<LoginState>({});
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();

  if (state.created) return <CredentialsShown created={state.created} reset />;
  return (
    <div className="flex flex-col gap-2">
      {state.error && <FormMessage>{state.error}</FormMessage>}
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Give {name.split(" ")[0]} a new temporary password? Their current password stops working.</span>
          <Button type="button" size="sm" pending={pending} onClick={() => start(async () => setState(await action()))}>
            Reset password
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={() => setConfirming(false)} disabled={pending}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button type="button" size="sm" variant="secondary" className="self-start" onClick={() => setConfirming(true)}>
          Reset password
        </Button>
      )}
    </div>
  );
}
