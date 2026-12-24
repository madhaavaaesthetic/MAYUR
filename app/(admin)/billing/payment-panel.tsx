"use client";

import { useState, useTransition } from "react";
import { useSubmitKey } from "@/components/use-submit-key";
import { Plus, Trash2 } from "lucide-react";
import { Button, buttonClass, iconButtonClass } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { EMI_PROVIDERS, EMI_TENURES, EMI_TERMS, MANUAL_METHODS, PAYMENT_METHODS, type PaymentMethod } from "@/config/billing";
import { formatINR, paiseToRupeesInput, rupeesToPaise } from "@/lib/money";
import { recordPayment } from "./actions";

type Split = { key: number; method: PaymentMethod; amount: string; txnRef: string };
let n = 0;

const nextMonth = () => {
  const d = new Date();
  d.setMonth(d.getMonth() + 1);
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
};
const blankEmi = () => ({ provider: "Savein", providerOther: "", reference: "", tenure: "6", emi: "", emiTouched: false, noCost: true, interest: "", fee: "", firstDue: nextMonth(), notes: "", told: false });

/**
 * Split payment capture (cash + UPI + card + EMI …). Against an invoice it can't exceed the balance;
 * without one it is an advance that goes into the patient's wallet. An EMI line opens the financing
 * details (provider, loan reference, tenure, instalment) and records the plan with its monthly schedule.
 */
export function PaymentPanel({
  branchId,
  patientId,
  invoiceId,
  balancePaise,
  walletPaise,
  autoFocus,
  canEmi = false,
}: {
  branchId: string;
  patientId: string;
  invoiceId: string | null;
  balancePaise: number | null;
  walletPaise: number;
  autoFocus?: boolean;
  /** billing.edit (reception, accountant, managers) — EMI needs an invoice and this permission. */
  canEmi?: boolean;
}) {
  const [splits, setSplits] = useState<Split[]>([{ key: ++n, method: "cash", amount: balancePaise ? paiseToRupeesInput(balancePaise) : "", txnRef: "" }]);
  const [emi, setEmi] = useState(blankEmi);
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
  const submitKey = useSubmitKey();
  const methods = MANUAL_METHODS.filter((m) => (m !== "wallet" || invoiceId) && (m !== "emi" || (invoiceId && canEmi)));

  const amounts = splits.map((s) => rupeesToPaise(s.amount));
  const total = amounts.reduce<number>((a, v) => a + (v && !Number.isNaN(v) ? v : 0), 0);
  const left = balancePaise == null ? null : balancePaise - total;
  const emiIndex = splits.findIndex((s) => s.method === "emi");
  const financed = emiIndex >= 0 ? (amounts[emiIndex] ?? 0) || 0 : 0;
  const downPayment = total - financed;
  const tenure = Number(emi.tenure) || 0;
  const suggestedEmi = financed > 0 && tenure > 0 ? Math.ceil(financed / tenure / 100) * 100 : 0;
  const emiPaise = emi.emiTouched ? rupeesToPaise(emi.emi) : suggestedEmi;
  const setE = (p: Partial<ReturnType<typeof blankEmi>>) => setEmi((x) => ({ ...x, ...p }));

  function submit() {
    setError(null);
    setDone(null);
    if (amounts.some((a) => a === null || Number.isNaN(a) || a <= 0)) return setError("Enter an amount for every method.");
    if (left != null && left < 0) return setError("That's more than the balance due.");
    if (emiIndex >= 0) {
      if (splits.filter((s) => s.method === "emi").length > 1) return setError("Use one EMI line only.");
      if (emi.provider === "Other" && emi.providerOther.trim().length < 2) return setError("Type the EMI provider's name.");
      if (emi.reference.trim().length < 3) return setError("Enter the EMI loan / application reference number.");
      if (!(tenure >= 1 && tenure <= 60)) return setError("EMI tenure must be 1 to 60 months.");
      if (!emiPaise || Number.isNaN(emiPaise) || emiPaise <= 0) return setError("Enter the monthly EMI amount.");
      if (emiPaise * tenure < financed) return setError("The instalments add up to less than the EMI amount financed.");
      if (!emi.firstDue) return setError("Enter the first instalment date.");
      if (!emi.told) return setError("Confirm that the patient has been told about the EMI terms.");
    }
    start(async () => {
      const res = await recordPayment({
        branchId,
        patientId,
        invoiceId,
        splits: splits.map((s, i) => ({ method: s.method, amountPaise: amounts[i]!, txnRef: (s.method === "emi" ? emi.reference : s.txnRef).trim() || null })),
        notes: notes.trim() || null,
        emi:
          emiIndex >= 0
            ? {
                provider: emi.provider === "Other" ? emi.providerOther.trim() : emi.provider,
                referenceNo: emi.reference.trim(),
                tenureMonths: tenure,
                emiPaise: emiPaise!,
                interestPct: emi.noCost ? 0 : Number(emi.interest) || 0,
                processingFeePaise: rupeesToPaise(emi.fee) ?? 0,
                firstDueDate: emi.firstDue,
                notes: emi.notes.trim(),
              }
            : null,
        submitKey: submitKey.get(),
      });
      if (res.error) return setError(res.error);
      submitKey.renew();
      setDone(`Payment saved · receipt ${res.receipt}${emiIndex >= 0 ? " · EMI plan recorded" : ""}`);
      setSplits([{ key: ++n, method: "cash", amount: "", txnRef: "" }]);
      setEmi(blankEmi());
      setNotes("");
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {done && <FormMessage tone="success">{done}</FormMessage>}
      {error && <FormMessage>{error}</FormMessage>}
      {splits.map((s, i) => (
        <div key={s.key} className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <Select aria-label="Payment method" value={s.method} onChange={(e) => setSplits((xs) => xs.map((x) => (x.key === s.key ? { ...x, method: e.target.value as PaymentMethod } : x)))}>
            {methods.map((m) => (
              <option key={m} value={m} disabled={m === "emi" && emiIndex >= 0 && emiIndex !== i}>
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
          <button type="button" onClick={() => setSplits((xs) => xs.filter((x) => x.key !== s.key))} disabled={splits.length === 1} className={iconButtonClass("danger")} aria-label="Remove this method">
            <Trash2 aria-hidden />
          </button>
          {s.method !== "cash" && s.method !== "wallet" && s.method !== "emi" && (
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

      {emiIndex >= 0 && (
        <fieldset className="flex flex-col gap-3 rounded-[var(--radius-control)] border border-border bg-surface-sunken/60 p-3">
          <legend className="px-1 text-sm font-semibold text-text">EMI details</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="EMI provider" htmlFor="emi-provider" required>
              <Select id="emi-provider" value={emi.provider} onChange={(e) => setE({ provider: e.target.value })}>
                {EMI_PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </Select>
            </Field>
            {emi.provider === "Other" ? (
              <Field label="Provider name" htmlFor="emi-provider-other" required>
                <Input id="emi-provider-other" value={emi.providerOther} onChange={(e) => setE({ providerOther: e.target.value })} maxLength={60} />
              </Field>
            ) : (
              <span className="hidden sm:block" />
            )}
            <Field label="Loan / application no." htmlFor="emi-ref" required hint="As shown in the provider's app">
              <Input id="emi-ref" value={emi.reference} onChange={(e) => setE({ reference: e.target.value })} maxLength={60} placeholder="e.g. SVN-2611-48213" />
            </Field>
            <Field label="Tenure (months)" htmlFor="emi-tenure" required>
              <Select id="emi-tenure" value={emi.tenure} onChange={(e) => setE({ tenure: e.target.value })}>
                {EMI_TENURES.map((t) => (
                  <option key={t} value={t}>
                    {t} months
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Monthly EMI (₹)" htmlFor="emi-amt" required hint={suggestedEmi ? `Financed ${formatINR(financed)} ÷ ${tenure} = ${formatINR(suggestedEmi)}` : undefined}>
              <Input
                id="emi-amt"
                inputMode="decimal"
                value={emi.emiTouched ? emi.emi : suggestedEmi ? paiseToRupeesInput(suggestedEmi) : ""}
                onChange={(e) => setE({ emi: e.target.value, emiTouched: true })}
                className="tabular-nums"
              />
            </Field>
            <Field label="First instalment on" htmlFor="emi-first" required>
              <Input id="emi-first" type="date" value={emi.firstDue} onChange={(e) => setE({ firstDue: e.target.value })} />
            </Field>
            <label className="flex items-center gap-2 self-end pb-2 text-sm">
              <input type="checkbox" checked={emi.noCost} onChange={(e) => setE({ noCost: e.target.checked })} /> No-cost EMI (0% interest)
            </label>
            {!emi.noCost && (
              <Field label="Interest (% a year)" htmlFor="emi-int">
                <Input id="emi-int" inputMode="decimal" value={emi.interest} onChange={(e) => setE({ interest: e.target.value })} />
              </Field>
            )}
            <Field label="Processing fee (₹)" htmlFor="emi-fee" hint="Charged by the provider, if any">
              <Input id="emi-fee" inputMode="decimal" value={emi.fee} onChange={(e) => setE({ fee: e.target.value })} />
            </Field>
            <Field label="Notes" htmlFor="emi-notes" className="sm:col-span-2">
              <Input id="emi-notes" value={emi.notes} onChange={(e) => setE({ notes: e.target.value })} maxLength={300} placeholder="e.g. auto-debit from HDFC account" />
            </Field>
          </div>
          <p className="text-xs text-text-muted">
            Financed {formatINR(financed)}
            {downPayment > 0 ? ` · down payment ${formatINR(downPayment)} (the other lines above)` : ""}
            {emiPaise && tenure ? ` · ${tenure} × ${formatINR(emiPaise)} = ${formatINR(emiPaise * tenure)}` : ""}
          </p>
          <label className="flex items-start gap-2 rounded-[var(--radius-control)] bg-status-scheduled-tint/70 p-2.5 text-xs text-text">
            <input type="checkbox" className="mt-0.5" checked={emi.told} onChange={(e) => setE({ told: e.target.checked })} />
            <span>
              I have explained to the patient: <em>{EMI_TERMS}</em>
            </span>
          </label>
        </fieldset>
      )}

      <button
        type="button"
        onClick={() => setSplits((xs) => [...xs, { key: ++n, method: "upi", amount: left && left > 0 ? paiseToRupeesInput(left) : "", txnRef: "" }])}
        className={buttonClass("secondary", "sm", "self-start")}
      >
        <Plus aria-hidden /> Split with another method
      </button>
      <Input aria-label="Payment note" placeholder="Note (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} className="h-9" />
      <div className="flex items-center justify-between gap-3 text-sm">
        <span className="text-text-muted">
          Paying <span className="font-semibold tabular-nums text-text">{formatINR(total)}</span>
          {left != null && left > 0 && <> · {formatINR(left)} will stay due</>}
        </span>
        <Button type="button" onClick={submit} pending={pending} disabled={total <= 0}>
          {pending ? "Saving…" : invoiceId ? (emiIndex >= 0 ? "Record payment & EMI" : "Record payment") : "Add to wallet"}
        </Button>
      </div>
    </div>
  );
}
