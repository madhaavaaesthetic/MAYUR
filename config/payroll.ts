/** Payroll vocabulary shared by server pages and client widgets (plain values: safe on both sides). */

export const PAY_METHODS = { bank: "Bank transfer", upi: "UPI", cash: "Cash", cheque: "Cheque" } as const;
export type PayMethod = keyof typeof PAY_METHODS;

export const RUN_STATUS = {
  draft: { label: "Draft", tone: "warning" },
  finalized: { label: "Finalised · to pay", tone: "info" },
  paid: { label: "Paid", tone: "success" },
} as const;

/** Per-day pay is monthly salary ÷ 30, whatever the calendar month. */
export const PAYROLL_CYCLE_DAYS = 30;
