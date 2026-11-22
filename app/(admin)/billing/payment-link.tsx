"use client";

import { useState, useTransition } from "react";
import { Link2 } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { formatINR } from "@/lib/money";
import { createPaymentLinkAction } from "./actions";

/**
 * Creates a Razorpay link for the balance that staff can copy and hand to the patient. MAYUR itself
 * sends nothing over WhatsApp (client decision); patients can also pay from the portal. The payment is
 * recorded only when Razorpay's webhook confirms it.
 */
export function PaymentLinkButton({
  branchId,
  patientId,
  invoiceId,
  amountPaise,
  connected,
}: {
  branchId: string;
  patientId: string;
  invoiceId: string | null;
  amountPaise: number;
  connected: boolean;
}) {
  const [link, setLink] = useState<{ url: string; amountPaise: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  // A link is for a fixed amount: once the balance changes, it no longer matches. Offer a fresh one.
  const stale = link && link.amountPaise !== amountPaise ? link : null;
  const url = link && !stale ? link.url : null;

  if (!connected) {
    return <p className="text-xs text-text-muted">Online payment links appear here once Razorpay is connected.</p>;
  }

  return (
    <div className="flex flex-col gap-2">
      {error && <FormMessage>{error}</FormMessage>}
      {stale && (
        <p className="text-xs text-status-no-show">
          The earlier link was for {formatINR(stale.amountPaise)}; the balance has changed. Send the patient a new link (anything paid on the old one goes to their wallet).
        </p>
      )}
      {url ? (
        <>
          <p className="break-all rounded-[var(--radius-control)] bg-surface-sunken px-3 py-2 font-mono text-xs">{url}</p>
          <button
            type="button"
            className={buttonClass("secondary", "sm", "self-start")}
            onClick={() => navigator.clipboard.writeText(url).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}
          >
            {copied ? "Copied" : "Copy link"}
          </button>
          <p className="text-xs text-text-muted">The payment shows up here automatically once the patient pays. Patients can also pay from their portal.</p>
        </>
      ) : (
        <button
          type="button"
          disabled={pending}
          className={buttonClass("secondary", "sm", "self-start")}
          onClick={() =>
            start(async () => {
              setError(null);
              const res = await createPaymentLinkAction({ branchId, patientId, invoiceId, amountPaise });
              if (res.error) setError(res.error);
              else setLink(res.url ? { url: res.url, amountPaise } : null);
            })
          }
        >
          <Link2 className="size-3.5" aria-hidden /> {pending ? "Creating…" : `Payment link for ${formatINR(amountPaise)}`}
        </button>
      )}
    </div>
  );
}
