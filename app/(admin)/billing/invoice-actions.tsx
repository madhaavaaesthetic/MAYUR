"use client";

import { useState, useTransition } from "react";
import { Printer } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { ReasonAction } from "@/components/ui/reason-action";
import { reversePayment, startInvoicePackages, voidInvoice } from "./actions";

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className={buttonClass("secondary", "sm")}>
      <Printer className="size-3.5" aria-hidden /> Print
    </button>
  );
}

export function VoidInvoiceButton({ invoiceId }: { invoiceId: string }) {
  return <ReasonAction label="Void invoice" question="Why is this invoice being voided? (kept in the audit log)" placeholder="e.g. billed to the wrong patient" run={(r) => voidInvoice(invoiceId, r)} />;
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
      question="Why is this payment being reversed?" placeholder="wrong amount, bounced, refunded…" confirmLabel="Reverse payment"
      run={(r) => reversePayment(paymentId, r)}
      className="text-xs font-semibold text-destructive hover:underline"
    />
  );
}
