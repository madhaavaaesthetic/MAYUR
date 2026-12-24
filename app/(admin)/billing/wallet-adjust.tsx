"use client";

import { useState, useTransition } from "react";
import { useSubmitKey } from "@/components/use-submit-key";
import { Button, buttonClass } from "@/components/ui/button";
import { FormMessage, Input, Select } from "@/components/ui/form";
import { rupeesToPaise } from "@/lib/money";
import { adjustWallet } from "./actions";

/** Manager-only manual credit/debit (goodwill, corrections). Every change is in the ledger and audit log. */
export function WalletAdjust({ patientId }: { patientId: string }) {
  const [open, setOpen] = useState(false);
  const [dir, setDir] = useState<"credit" | "debit">("credit");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const submitKey = useSubmitKey();

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "xs")}>
        Adjust wallet…
      </button>
    );
  }
  const paise = rupeesToPaise(amount);
  const valid = paise !== null && !Number.isNaN(paise) && paise > 0 && reason.trim().length > 0;
  return (
    <div className="flex flex-col gap-2">
      {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
      <div className="grid grid-cols-[110px_1fr] gap-2">
        <Select aria-label="Credit or debit" value={dir} onChange={(e) => setDir(e.target.value as "credit" | "debit")}>
          <option value="credit">Add</option>
          <option value="debit">Deduct</option>
        </Select>
        <Input aria-label="Amount in rupees" inputMode="decimal" placeholder="₹" value={amount} onChange={(e) => setAmount(e.target.value)} className="tabular-nums" />
      </div>
      <Input aria-label="Reason" placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!valid || pending}
          onClick={() =>
            start(async () => {
              const res = await adjustWallet(patientId, dir === "credit" ? paise! : -paise!, reason, submitKey.get());
              if (res.error) return setMsg({ tone: "error", text: res.error });
              submitKey.renew();
              setMsg({ tone: "success", text: "Wallet updated." });
              setAmount("");
              setReason("");
            })
          }
        >
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}
