/** Enquiry pipeline (PRD §6.6, SOP 6.2 enquiry workflow). Keys match the DB check constraints. */
export const ENQUIRY_SOURCES = {
  walk_in: "Walk-in",
  call: "Phone call",
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  facebook: "Facebook",
  google: "Google",
  website: "Website",
  referral: "Referral",
  doctor: "Doctor (after consultation)",
  other: "Other",
} as const;

export const ENQUIRY_STATUSES = [
  { key: "new", label: "New", tone: "info" },
  { key: "contacted", label: "Contacted", tone: "info" },
  { key: "consulted", label: "Consulted", tone: "gold" },
  { key: "quoted", label: "Quoted", tone: "gold" },
  { key: "negotiation", label: "Negotiation", tone: "warning" },
  { key: "won", label: "Won", tone: "success" },
  { key: "lost", label: "Lost", tone: "danger" },
] as const;

export type EnquiryStatus = (typeof ENQUIRY_STATUSES)[number]["key"];
export const OPEN_STATUSES: EnquiryStatus[] = ["new", "contacted", "consulted", "quoted", "negotiation"];

export const LOST_REASONS = ["Price too high", "Chose another clinic", "Not reachable", "Not interested now", "Medical reason / not suitable", "Distance / timing", "Other"] as const;

export const ACTIVITY_KINDS = { note: "Note", call: "Call", visit: "Visit", message: "Message" } as const;

export const QUOTE_STATUSES = {
  draft: { label: "Draft", tone: "neutral" },
  sent: { label: "Shared with patient", tone: "info" },
  accepted: { label: "Accepted", tone: "success" },
  rejected: { label: "Declined", tone: "danger" },
  superseded: { label: "Replaced by a newer version", tone: "neutral" },
  converted: { label: "Invoiced", tone: "success" },
} as const;

export type QuoteItem = { kind: "service" | "package" | "product" | "other"; ref_id: string | null; description: string; sessions: number | null; qty: number; rate_paise: number; discount_pct: number };

export function statusLabel(key: string) {
  return ENQUIRY_STATUSES.find((s) => s.key === key)?.label ?? key;
}
