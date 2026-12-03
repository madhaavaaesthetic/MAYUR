"use client";

import Link from "@/components/ui/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input } from "@/components/ui/form";
import { prepareDayClose, waiveBilling } from "./actions";

const inr = (p: number) => `₹${(p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export type DayFigures = {
  byMethod: Record<string, number>;
  invoices: number;
  invoicedPaise: number;
  discountPaise: number;
  voided: number;
  creditNotesPaise: number;
  reversedPayments: number;
  packageSalesPaise: number;
  sessionsDone: number;
  pendingPaise: number;
};
export type UnbilledVisit = { id: string; patient: string; time: string };
/** Checked in (or in treatment) but never completed: must be completed or resolved before the closure. */
export type OpenVisit = { id: string; patient: string; time: string; status: string };

/** Daily financial closure (Accountant SOP 7.3): verify the day's figures, count cash, record handover. */
export function DayClosePanel({
  branchId,
  day,
  figures,
  unbilled,
  openVisits = [],
  prepared,
  canWaive,
}: {
  branchId: string;
  day: string;
  figures: DayFigures;
  unbilled: UnbilledVisit[];
  openVisits?: OpenVisit[];
  prepared: { by: string; at: string; difference: number; handedTo: string } | null;
  canWaive: boolean;
}) {
  const router = useRouter();
  const cash = figures.byMethod.cash ?? 0;
  const [v, setV] = useState({ cashCountedRupees: "", digital: false, invoices: false, discounts: false, packages: false, pending: false, handedTo: "", note: "" });
  const [waive, setWaive] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const counted = v.cashCountedRupees.trim() === "" ? null : Math.round(Number(v.cashCountedRupees) * 100);
  const diff = counted === null ? 0 : counted - cash;
  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
      else router.refresh();
    });
  const check = (key: "digital" | "invoices" | "discounts" | "packages" | "pending", label: React.ReactNode) => (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-1" checked={v[key]} onChange={(e) => setV((x) => ({ ...x, [key]: e.target.checked }))} />
      <span>{label}</span>
    </label>
  );

  return (
    <Card className="mb-4">
      <CardHeader
        title="Daily financial closure"
        eyebrow="Accountant SOP 7.3 · required before the Center Head closes the day"
        actions={prepared ? <span className="text-xs font-semibold text-status-completed">Prepared by {prepared.by} · {prepared.at}</span> : undefined}
      />
      <div className="grid gap-5 p-5 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          {openVisits.length > 0 && (
            <div className="rounded-[var(--radius-control)] border border-status-no-show/40 bg-status-no-show-tint p-3 text-sm">
              <p className="font-semibold text-status-no-show">{openVisits.length} visit(s) were checked in but never completed</p>
              <p className="mt-0.5 text-xs text-text-muted">Complete each visit (or record what happened) so it can be billed before the closure.</p>
              <ul className="mt-2 flex flex-col gap-2">
                {openVisits.map((u) => (
                  <li key={u.id} className="flex flex-wrap items-center gap-2">
                    <span className="flex-1">
                      {u.patient} · {u.time} · {u.status === "engaged" ? "in treatment" : "checked in"}
                    </span>
                    <Link href={`/appointments/${u.id}`} className={buttonClass("secondary", "sm")}>
                      Open visit
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {unbilled.length > 0 && (
            <div className="rounded-[var(--radius-control)] border border-status-no-show/40 bg-status-no-show-tint p-3 text-sm">
              <p className="font-semibold text-status-no-show">Every service must be billed — {unbilled.length} completed visit(s) have no invoice</p>
              <ul className="mt-2 flex flex-col gap-2">
                {unbilled.map((u) => (
                  <li key={u.id} className="flex flex-wrap items-center gap-2">
                    <span className="flex-1">
                      {u.patient} · {u.time}
                    </span>
                    <Link href={`/billing/new?appointment=${u.id}`} className={buttonClass("secondary", "sm")}>
                      Bill
                    </Link>
                    {canWaive && (
                      <>
                        <Input aria-label="Why not billed" className="h-8 w-48" placeholder="Why not billed" value={waive[u.id] ?? ""} onChange={(e) => setWaive((x) => ({ ...x, [u.id]: e.target.value }))} />
                        <button type="button" disabled={pending || (waive[u.id] ?? "").trim().length < 5} className={buttonClass("ghost", "sm")} onClick={() => run(() => waiveBilling(u.id, waive[u.id]!))}>
                          No charge
                        </button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
            {Object.entries(figures.byMethod).map(([m, p]) => (
              <div key={m} className="contents">
                <dt className="capitalize text-text-muted">{m === "bank" ? "Bank / NEFT" : m}</dt>
                <dd className="text-right tabular-nums">{inr(p)}</dd>
              </div>
            ))}
            <dt className="text-text-muted">Invoices</dt>
            <dd className="text-right tabular-nums">
              {figures.invoices} · {inr(figures.invoicedPaise)}
            </dd>
            <dt className="text-text-muted">Discounts</dt>
            <dd className="text-right tabular-nums">{inr(figures.discountPaise)}</dd>
            <dt className="text-text-muted">Credit notes / reversals / voids</dt>
            <dd className="text-right tabular-nums">
              {inr(figures.creditNotesPaise)} · {figures.reversedPayments} · {figures.voided}
            </dd>
            <dt className="text-text-muted">Package sales · sessions done</dt>
            <dd className="text-right tabular-nums">
              {inr(figures.packageSalesPaise)} · {figures.sessionsDone}
            </dd>
            <dt className="text-text-muted">Pending on today&apos;s invoices</dt>
            <dd className="text-right tabular-nums">{inr(figures.pendingPaise)}</dd>
          </dl>
        </div>
        <div className="flex flex-col gap-3">
          {error && <FormMessage>{error}</FormMessage>}
          <Field label={`Cash counted in the drawer (system: ${inr(cash)})`} htmlFor="dc-cash" required>
            <Input id="dc-cash" inputMode="decimal" placeholder="₹" value={v.cashCountedRupees} onChange={(e) => setV((x) => ({ ...x, cashCountedRupees: e.target.value }))} />
          </Field>
          {counted !== null && diff !== 0 && (
            <Field label={`Difference ${diff > 0 ? "+" : ""}${inr(diff)} — explain it`} htmlFor="dc-note" required hint="Management is alerted immediately (SOP: report any discrepancy).">
              <Input id="dc-note" value={v.note} onChange={(e) => setV((x) => ({ ...x, note: e.target.value }))} maxLength={500} />
            </Field>
          )}
          {check("digital", "UPI, card and bank payments verified against the terminal / bank app")}
          {check("invoices", "Total invoices generated checked")}
          {check("discounts", "Discounts and refunds checked against policy and approvals")}
          {check("packages", "Package sales and session utilisation checked")}
          {check("pending", "Pending payments reviewed")}
          <Field label="Cash handed over to" htmlFor="dc-to" required>
            <Input id="dc-to" value={v.handedTo} onChange={(e) => setV((x) => ({ ...x, handedTo: e.target.value }))} maxLength={120} placeholder="Name / safe / bank deposit" />
          </Field>
          <Button
            type="button"
            disabled={pending || unbilled.length > 0 || openVisits.length > 0}
            onClick={() =>
              counted !== null && diff !== 0 && v.note.trim().length < 5
                ? setError("The counted cash differs from the system. Explain the difference in the note.")
                : run(() => prepareDayClose(branchId, day, v))
            }
          >
            {prepared ? "Update closure" : "Save financial closure"}
          </Button>
          {prepared && prepared.difference !== 0 && <p className="text-xs text-destructive">Recorded difference: {inr(prepared.difference)}</p>}
        </div>
      </div>
    </Card>
  );
}
