"use client";

import { useState, useTransition } from "react";
import { useSubmitKey } from "@/components/use-submit-key";
import { useRouter } from "next/navigation";
import { Button, buttonClass } from "@/components/ui/button";
import { FormMessage, Input } from "@/components/ui/form";
import { formatINR, paiseToRupeesInput, rupeesToPaise } from "@/lib/money";
import { createCreditNote } from "./actions";

/** Issue a credit note. Shows how it settles: first against the balance due, the rest back to the wallet. */
export function CreditNoteForm({ invoiceId, creditablePaise, balancePaise }: { invoiceId: string; creditablePaise: number; balancePaise: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(paiseToRupeesInput(creditablePaise));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const submitKey = useSubmitKey();

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "sm")}>
        Issue credit note…
      </button>
    );
  }

  const paise = rupeesToPaise(amount);
  const valid = paise !== null && !Number.isNaN(paise) && paise > 0 && paise <= creditablePaise;
  const toDue = valid ? Math.min(paise!, balancePaise) : 0;
  const toWallet = valid ? paise! - toDue : 0;

  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      <div className="grid grid-cols-[1fr_2fr] gap-2">
        <Input aria-label="Credit amount in rupees" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="tabular-nums" />
        <Input aria-label="Reason" placeholder="Reason (printed on the note)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
      </div>
      <p className="text-xs text-text-muted">
        Up to {formatINR(creditablePaise)}. GST is reversed in proportion.
        {valid && (
          <>
            {" "}
            {toDue > 0 && <>{formatINR(toDue)} clears the balance due. </>}
            {toWallet > 0 && <>{formatINR(toWallet)} goes back to the patient&apos;s wallet.</>}
          </>
        )}
      </p>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          pending={pending} disabled={!valid || !reason.trim()}
          onClick={() =>
            start(async () => {
              setError(null);
              const res = await createCreditNote(invoiceId, paise!, reason, submitKey.get());
              if (res.error) return setError(res.error);
              submitKey.renew();
              setOpen(false);
              setReason("");
              if (res.id) router.push(`/billing/credit-notes/${res.id}`);
            })
          }
        >
          {pending ? "Issuing…" : "Issue credit note"}
        </Button>
      </div>
    </div>
  );
}
