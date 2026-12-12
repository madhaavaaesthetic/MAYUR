/** Billing vocabularies shared by the invoice builder, invoice page, lists and the portal. */

export const REVENUE_SOURCES = ["Walk-in", "Existing patient", "Referral", "Website", "Instagram", "Facebook", "Google", "Doctor referral", "Camp / event", "Other"] as const;

export const PAYMENT_METHODS = {
  cash: "Cash",
  upi: "UPI",
  card: "Card",
  bank: "Bank / NEFT",
  wallet: "Wallet",
  razorpay: "Razorpay (online)",
  emi: "EMI",
  other: "Other",
} as const;
export type PaymentMethod = keyof typeof PAYMENT_METHODS;
/** Methods staff can pick by hand (Razorpay arrives through its webhook). */
export const MANUAL_METHODS: PaymentMethod[] = ["cash", "upi", "card", "emi", "bank", "wallet", "other"];

/** EMI financing partners. Savein and Fibe are the clinic's providers; others can be typed in. */
export const EMI_PROVIDERS = ["Savein", "Fibe", "Bajaj Finserv", "Other"] as const;
export const EMI_TENURES = [3, 6, 9, 12, 18, 24] as const;
export const EMI_INSTALMENT_STATUS = {
  due: { label: "Due", tone: "warning" },
  paid: { label: "Paid", tone: "success" },
  missed: { label: "Missed", tone: "danger" },
  waived: { label: "Waived", tone: "neutral" },
} as const;
export type EmiInstalmentStatus = keyof typeof EMI_INSTALMENT_STATUS;

/** Printed on every invoice that uses EMI, and shown before staff confirm it. */
export const EMI_TERMS =
  "EMI chosen: the financed amount is repaid to the EMI provider in the monthly instalments shown above. Once the EMI option is chosen, the full remaining balance must be paid, whether or not all the treatment sessions are taken.";

export const INVOICE_STATUSES = {
  unpaid: { label: "Unpaid", tone: "danger" },
  partial: { label: "Partly paid", tone: "warning" },
  paid: { label: "Paid", tone: "success" },
  void: { label: "Void", tone: "neutral" },
} as const;
export type InvoiceStatus = keyof typeof INVOICE_STATUSES;

export const LINE_KINDS = { service: "Service", package: "Package", consultation: "Consultation", product: "Product", other: "Other" } as const;
export type LineKind = keyof typeof LINE_KINDS;

/** Common GST slabs offered in the line editor (any 0–40 value is accepted). */
export const GST_SLABS = [0, 5, 12, 18, 28] as const;
