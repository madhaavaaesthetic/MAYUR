/** Labels shared by the quality page (server) and its forms (client). */
export const INCIDENT_KINDS = {
  reaction: "Unexpected reaction",
  medical_emergency: "Medical emergency",
  equipment_malfunction: "Equipment malfunction",
  infection_breach: "Infection-control breach",
  referral: "Referral to higher-level care",
  data_breach: "Data breach / privacy",
  other: "Other",
} as const;

export const COMPLAINT_STEPS = [
  { key: "manager_informed", label: "Registered & manager informed" },
  { key: "clinical_review", label: "Clinical review" },
  { key: "investigating", label: "Investigation" },
  { key: "resolved", label: "Resolution" },
  { key: "communicated", label: "Patient communication" },
  { key: "closed", label: "Closed" },
] as const;
export const COMPLAINT_CATEGORIES: Record<string, string> = {
  service: "Service",
  clinical: "Clinical / treatment result",
  billing: "Billing",
  staff: "Staff behaviour",
  facility: "Facility / hygiene",
  other: "Other",
};
