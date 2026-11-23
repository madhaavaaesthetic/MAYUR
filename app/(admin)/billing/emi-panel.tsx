"use client";

import { useState, useTransition } from "react";
import { Badge } from "@/components/ui/card";
import { Button, buttonClass } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/form";
import { ReasonAction } from "@/components/ui/reason-action";
import { EMI_INSTALMENT_STATUS, type EmiInstalmentStatus } from "@/config/billing";
import type { EmiPlan } from "@/lib/invoice-doc";
import { formatINR } from "@/lib/money";
import { formatDate } from "@/lib/utils";
import { closeEmiPlan, updateEmiInstalment } from "./actions";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

/** Staff view of EMI plans on an invoice: the schedule, and updating instalments as the provider confirms them. */
export function EmiPanel({ plans, canEdit, canApprove }: { plans: EmiPlan[]; canEdit: boolean; canApprove: boolean }) {
  return (
    <div className="flex flex-col divide-y divide-border">
      {plans.map((pl) => (
        <div key={pl.id} className="flex flex-col gap-3 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-text">
                {pl.provider} · {pl.tenure_months} × {formatINR(pl.emi_paise)}
              </p>
              <p className="font-mono text-xs text-text-muted">Ref {pl.reference_no}</p>
            </div>
            <Badge tone={pl.status === "active" ? "info" : pl.status === "closed" ? "success" : "neutral"}>{pl.status === "active" ? "Running" : pl.status === "closed" ? "Closed" : "Cancelled"}</Badge>
          </div>
          {pl.status !== "active" && pl.closed_reason && <p className="text-xs text-text-muted">{pl.closed_reason}</p>}
          <ul className="flex flex-col divide-y divide-border rounded-[var(--radius-control)] border border-border">
            {pl.emi_installments.map((i) => (
              <Instalment key={i.id} i={i} active={pl.status === "active"} canEdit={canEdit} canApprove={canApprove} />
            ))}
          </ul>
          {canApprove && pl.status === "active" && (
            <div className="flex flex-wrap justify-end gap-2">
              <ReasonAction label="Close plan (foreclosed)" question="Why is this plan being closed?" placeholder="e.g. paid off early with the provider" confirmLabel="Close plan" run={(r) => closeEmiPlan(pl.id, "closed", r)} className={buttonClass("secondary", "xs")} />
              <ReasonAction label="Cancel plan" question="Why cancel this EMI plan?" placeholder="e.g. entered by mistake" confirmLabel="Cancel plan" run={(r) => closeEmiPlan(pl.id, "cancelled", r)} className={buttonClass("danger", "xs")} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Instalment({ i, active, canEdit, canApprove }: { i: EmiPlan["emi_installments"][number]; active: boolean; canEdit: boolean; canApprove: boolean }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ status: i.status === "due" ? "paid" : i.status, paidOn: i.paid_on ?? today(), reference: i.reference ?? "", note: i.note ?? "" });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const overdue = i.status === "due" && i.due_date < today();
  const st = EMI_INSTALMENT_STATUS[i.status as EmiInstalmentStatus];
  return (
    <li className="px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-6 text-text-muted">{i.seq}</span>
        <span className="flex-1">
          {formatDate(i.due_date)} · <span className="tabular-nums">{formatINR(i.amount_paise)}</span>
          {i.paid_on && <span className="text-xs text-text-muted"> · paid {formatDate(i.paid_on)}</span>}
          {i.reference && <span className="text-xs text-text-muted"> · {i.reference}</span>}
        </span>
        <Badge tone={overdue ? "danger" : st?.tone ?? "neutral"}>{overdue ? "Overdue" : st?.label ?? i.status}</Badge>
        {canEdit && active && !open && (
          <button type="button" className={buttonClass("secondary", "xs")} onClick={() => setOpen(true)}>
            Update
          </button>
        )}
      </div>
      {i.note && !open && <p className="ml-8 text-xs text-text-muted">{i.note}</p>}
      {open && (
        <div className="ml-8 mt-2 grid gap-2 sm:grid-cols-2">
          <Select aria-label="Instalment status" value={v.status} onChange={(e) => setV((x) => ({ ...x, status: e.target.value }))} className="h-9">
            <option value="paid">Paid</option>
            <option value="missed">Missed (bounced)</option>
            <option value="due">Still due</option>
            {canApprove && <option value="waived">Waived</option>}
          </Select>
          {v.status === "paid" ? (
            <Input aria-label="Paid on" type="date" value={v.paidOn} max={today()} onChange={(e) => setV((x) => ({ ...x, paidOn: e.target.value }))} className="h-9" />
          ) : (
            <span />
          )}
          <Input aria-label="Reference" placeholder="Provider reference (optional)" value={v.reference} onChange={(e) => setV((x) => ({ ...x, reference: e.target.value }))} className="h-9" maxLength={80} />
          <Input aria-label="Note" placeholder="Note (optional)" value={v.note} onChange={(e) => setV((x) => ({ ...x, note: e.target.value }))} className="h-9" maxLength={300} />
          {error && (
            <p role="alert" className="text-xs text-destructive sm:col-span-2">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button type="button" className={buttonClass("ghost", "xs")} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <Button
              type="button"
              size="xs"
              pending={pending}
              onClick={() =>
                start(async () => {
                  setError(null);
                  const res = await updateEmiInstalment({ id: i.id, ...v });
                  if (res.error) setError(res.error);
                  else setOpen(false);
                })
              }
            >
              Save
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
