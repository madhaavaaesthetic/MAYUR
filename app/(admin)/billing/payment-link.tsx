"use client";

import { useState, useTransition } from "react";
import { Link2 } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form";
import { formatINR } from "@/lib/money";
import { createPaymentLinkAction } from "./actions";

/**
 * Creates a Razorpay link for the balance and offers it to share. Sending goes through the staff
 * member's own WhatsApp (wa.me) until approved WhatsApp templates exist. The payment is recorded only
 * when Razorpay's webhook confirms it.
 */
export function PaymentLinkButton({
  branchId,
  patientId,
  invoiceId,
  amountPaise,
  patientPhone,
  patientName,
  connected,
}: {
  branchId: string;
  patientId: string;
  invoiceId: string | null;
  amountPaise: number;
  patientPhone: string | null;
  patientName: string;
  connected: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  if (!connected) {
    return <p className="text-xs text-text-muted">Online payment links appear here once Razorpay is connected.</p>;
  }
  const message = url ? `Hello ${patientName}, please pay ${formatINR(amountPaise)} to Madhaav Aesthetic using this secure link: ${url}` : "";
  const wa = patientPhone ? `https://wa.me/${patientPhone.replace(/\D/g, "")}?text=${encodeURIComponent(message)}` : null;

  return (
    <div className="flex flex-col gap-2">
      {error && <FormMessage>{error}</FormMessage>}
      {url ? (
        <>
          <p className="break-all rounded-[var(--radius-control)] bg-surface-sunken px-3 py-2 font-mono text-xs">{url}</p>
          <div className="flex gap-2">
            <button
              type="button"
              className={buttonClass("secondary", "sm")}
              onClick={() => navigator.clipboard.writeText(url).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}
            >
              {copied ? "Copied" : "Copy link"}
            </button>
            {wa && (
              <a href={wa} target="_blank" rel="noreferrer" className={buttonClass("primary", "sm")}>
                Send on WhatsApp
              </a>
            )}
          </div>
          <p className="text-xs text-text-muted">The payment shows up here automatically once the patient pays.</p>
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
              else setUrl(res.url ?? null);
            })
          }
        >
          <Link2 className="size-3.5" aria-hidden /> {pending ? "Creating…" : `Payment link for ${formatINR(amountPaise)}`}
        </button>
      )}
    </div>
  );
}
