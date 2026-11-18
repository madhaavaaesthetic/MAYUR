"use client";

import { useState, useTransition } from "react";
import { Printer } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { reversePayment, startInvoicePackages, voidInvoice } from "./actions";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClass("secondary", "sm")}>
      <Printer className="size-3.5" aria-hidden /> Print
    </button>
  );
}

/** Asks for a reason, runs the action, shows any error inline. */
function ReasonAction({ label, prompt, run, className }: { label: string; prompt: string; run: (reason: string) => Promise<{ error?: string }>; className?: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-end">
      <button
        type="button"
        disabled={pending}
        className={className ?? buttonClass("ghost", "sm", "text-destructive")}
        onClick={() => {
          const reason = window.prompt(prompt);
          if (!reason?.trim()) return;
          setError(null);
          start(async () => {
            const res = await run(reason);
            if (res.error) setError(res.error);
          });
        }}
      >
        {pending ? "Working…" : label}
      </button>
      {error && (
        <span role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}

export function VoidInvoiceButton({ invoiceId }: { invoiceId: string }) {
  return <ReasonAction label="Void invoice" prompt="Why is this invoice being voided? (kept in the audit log)" run={(r) => voidInvoice(invoiceId, r)} />;
}

export function StartPackagesButton({ invoiceId }: { invoiceId: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        disabled={pending}
        className={buttonClass("secondary", "sm")}
        onClick={() => start(async () => setError((await startInvoicePackages(invoiceId)).error ?? null))}
      >
        {pending ? "Starting…" : "Start package & plan sessions"}
      </button>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}

export function ReversePaymentButton({ paymentId }: { paymentId: string }) {
  return (
    <ReasonAction
      label="Reverse"
      prompt="Why is this payment being reversed? (wrong amount, bounced, refunded …)"
      run={(r) => reversePayment(paymentId, r)}
      className="text-xs font-semibold text-destructive hover:underline"
    />
  );
}
