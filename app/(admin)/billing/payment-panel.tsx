"use client";

import { useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Select } from "@/components/ui/form";
import { MANUAL_METHODS, PAYMENT_METHODS, type PaymentMethod } from "@/config/billing";
import { formatINR, paiseToRupeesInput, rupeesToPaise } from "@/lib/money";
import { recordPayment } from "./actions";

type Split = { key: number; method: PaymentMethod; amount: string; txnRef: string };
let n = 0;

/**
 * Split payment capture (cash + UPI + wallet …). Against an invoice it can't exceed the balance;
 * without one it is an advance that goes into the patient's wallet.
 */
export function PaymentPanel({
  branchId,
  patientId,
  invoiceId,
  balancePaise,
  walletPaise,
  autoFocus,
}: {
  branchId: string;
  patientId: string;
  invoiceId: string | null;
  balancePaise: number | null;
  walletPaise: number;
  autoFocus?: boolean;
}) {
  const [splits, setSplits] = useState<Split[]>([{ key: ++n, method: "cash", amount: balancePaise ? paiseToRupeesInput(balancePaise) : "", txnRef: "" }]);
  // After a part payment the page refreshes with the new balance: offer that as the next amount.
  const [seenBalance, setSeenBalance] = useState(balancePaise);
  if (seenBalance !== balancePaise) {
    setSeenBalance(balancePaise);
    setSplits([{ key: ++n, method: "cash", amount: balancePaise && balancePaise > 0 ? paiseToRupeesInput(balancePaise) : "", txnRef: "" }]);
  }
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const methods = invoiceId ? MANUAL_METHODS : MANUAL_METHODS.filter((m) => m !== "wallet");

  const amounts = splits.map((s) => rupeesToPaise(s.amount));
  const total = amounts.reduce<number>((a, v) => a + (v && !Number.isNaN(v) ? v : 0), 0);
  const left = balancePaise == null ? null : balancePaise - total;

  function submit() {
    setError(null);
    setDone(null);
    if (amounts.some((a) => a === null || Number.isNaN(a) || a <= 0)) return setError("Enter an amount for every method.");
    if (left != null && left < 0) return setError("That's more than the balance due.");
    start(async () => {
      const res = await recordPayment({
        branchId,
        patientId,
        invoiceId,
        splits: splits.map((s, i) => ({ method: s.method, amountPaise: amounts[i]!, txnRef: s.txnRef.trim() || null })),
        notes: notes.trim() || null,
      });
      if (res.error) return setError(res.error);
      setDone(`Payment saved · receipt ${res.receipt}`);
      setSplits([{ key: ++n, method: "cash", amount: "", txnRef: "" }]);
      setNotes("");
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {done && <FormMessage tone="success">{done}</FormMessage>}
      {error && <FormMessage>{error}</FormMessage>}
      {splits.map((s, i) => (
        <div key={s.key} className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <Select aria-label="Method" value={s.method} onChange={(e) => setSplits((xs) => xs.map((x) => (x.key === s.key ? { ...x, method: e.target.value as PaymentMethod } : x)))}>
            {methods.map((m) => (
              <option key={m} value={m}>
                {PAYMENT_METHODS[m]}
                {m === "wallet" ? ` (${formatINR(walletPaise)})` : ""}
              </option>
            ))}
          </Select>
          <Input
            aria-label="Amount in rupees"
            inputMode="decimal"
            placeholder="₹"
            value={s.amount}
            autoFocus={autoFocus && i === 0}
            onChange={(e) => setSplits((xs) => xs.map((x) => (x.key === s.key ? { ...x, amount: e.target.value } : x)))}
            className="tabular-nums"
          />
          <button
            type="button"
            onClick={() => setSplits((xs) => xs.filter((x) => x.key !== s.key))}
            disabled={splits.length === 1}
            className="rounded-full p-2 text-text-muted hover:text-destructive disabled:opacity-30"
            aria-label="Remove method"
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
          {s.method !== "cash" && s.method !== "wallet" && (
            <Input
              aria-label="Transaction reference"
              placeholder={s.method === "upi" || s.method === "card" || s.method === "bank" ? "Txn / UTR / approval code (required)" : "Reference (optional)"}
              value={s.txnRef}
              onChange={(e) => setSplits((xs) => xs.map((x) => (x.key === s.key ? { ...x, txnRef: e.target.value } : x)))}
              className="col-span-2 h-9"
            />
          )}
        </div>
      ))}
      <button
        type="button"
        onClick={() => setSplits((xs) => [...xs, { key: ++n, method: "upi", amount: left && left > 0 ? paiseToRupeesInput(left) : "", txnRef: "" }])}
        className="inline-flex items-center gap-1.5 self-start text-sm font-semibold text-peacock hover:underline"
      >
        <Plus className="size-4" aria-hidden /> Split with another method
      </button>
      <Input aria-label="Payment note" placeholder="Note (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} className="h-9" />
      <div className="flex items-center justify-between text-sm">
        <span className="text-text-muted">
          Paying <span className="font-semibold tabular-nums text-text">{formatINR(total)}</span>
          {left != null && left > 0 && <> · {formatINR(left)} will stay due</>}
        </span>
        <Button type="button" onClick={submit} disabled={pending || total <= 0}>
          {pending ? "Saving…" : invoiceId ? "Record payment" : "Add to wallet"}
        </Button>
      </div>
    </div>
  );
}
