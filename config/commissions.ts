/** Commission profiles (PRD §6.11, TrueAtoms model). Keys match DB checks. */
export const COMMISSION_SOURCES = {
  service_sale: { label: "Service sale", who: "Salesperson on the invoice" },
  package_sale: { label: "Package sale", who: "Salesperson on the invoice" },
  product_sale: { label: "Product sale", who: "Salesperson on the invoice" },
  service_performance: { label: "Service performed", who: "“Performed by” on the invoice line" },
  package_performance: { label: "Package session performed", who: "Staff who recorded the session" },
} as const;
export type CommissionSource = keyof typeof COMMISSION_SOURCES;

export const PROFILE_STATUSES = {
  draft: { label: "Draft", tone: "neutral" },
  active: { label: "Active", tone: "success" },
  inactive: { label: "Inactive", tone: "warning" },
  archived: { label: "Archived", tone: "neutral" },
} as const;

export const PAYOUT_METHODS = { salary: "With salary", bank_transfer: "Bank transfer", upi: "UPI", cash: "Cash", other: "Other" } as const;

export const TARGET_METRICS = { sales: "Sales (as salesperson)", performed: "Services & sessions performed" } as const;

export type Tier = { from_paise: number; rate: number };
