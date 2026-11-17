"use client";

import { useState, useTransition } from "react";
import { buttonClass } from "@/components/ui/button";
import { formatINR } from "@/lib/money";
import { payBill } from "./actions";

export function PayBillButton({ invoiceId, amountPaise, enabled }: { invoiceId: string; amountPaise: number; enabled: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (!enabled) return <p className="mt-2 text-xs text-text-muted">Online payment coming soon. Please pay at the clinic.</p>;
  return (
    <div className="mt-2">
      <button
        type="button"
        disabled={pending}
        className={buttonClass("primary", "sm")}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await payBill(invoiceId);
            if (res.url) window.location.assign(res.url);
            else setError(res.error ?? "Couldn't start the payment.");
          })
        }
      >
        {pending ? "Opening secure payment…" : `Pay ${formatINR(amountPaise)} online`}
      </button>
      {error && (
        <p role="alert" className="mt-1 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
