/**
 * Activity log: turns audit_logs rows (written by the app.audit_row trigger on every logged table) into
 * plain sentences. Who may read which rows is decided by the audit_logs RLS policy:
 * own entries for everyone, the center's staff for a Center Head (activity.center), all for super admins.
 */

export const AREA_LABELS: Record<string, string> = {
  patients: "Patients",
  patient_family: "Family links",
  patient_feedback: "Patient feedback",
  staff_profiles: "Staff",
  staff_branches: "Staff branches",
  staff_attendance: "Attendance",
  leave_requests: "Leave",
  shift_change_requests: "Shift changes",
  staff_off_days: "Days off",
  staff_checklists: "Onboarding checklists",
  staff_conduct_notes: "Conduct notes",
  staff_targets: "Targets",
  training_records: "Training",
  sop_acknowledgements: "SOP sign-off",
  staff_issue_reports: "Issue reports",
  role_permissions: "Permissions",
  branches: "Branches",
  businesses: "Business",
  rooms: "Rooms",
  equipment: "Equipment",
  equipment_daily_checks: "Equipment checks",
  equipment_events: "Equipment service",
  working_hours: "Hours",
  working_hour_breaks: "Breaks",
  holidays: "Holidays",
  services: "Services",
  service_categories: "Service categories",
  service_branch_prices: "Service prices",
  packages: "Packages",
  package_branch_prices: "Package prices",
  package_instances: "Packages sold",
  discount_caps: "Discount caps",
  settings: "Settings",
  data_requests: "Data requests",
  appointments: "Appointments",
  care_tasks: "Tasks",
  consultations: "Consultations",
  consultation_templates: "Consultation templates",
  rx_templates: "Rx templates",
  prescriptions: "Prescriptions",
  treatment_plans: "Treatment plans",
  treatment_records: "Treatment records",
  photos: "Photos",
  photo_exports: "Photo exports",
  consent_documents: "Consent forms",
  consent_acceptances: "Consent signatures",
  emi_plans: "EMI plans",
  emi_installments: "EMI instalments",
  invoices: "Invoices",
  invoice_revisions: "Invoice edits",
  payments: "Payments",
  payment_links: "Payment links",
  credit_notes: "Credit notes",
  wallet_transactions: "Wallet",
  day_closures: "Day close",
  day_close_checks: "Financial closure",
  checklist_runs: "Opening / closing checklists",
  checklist_templates: "Checklist templates",
  enquiries: "Enquiries",
  enquiry_activities: "Enquiry follow-ups",
  quotations: "Quotations",
  complaints: "Complaints",
  incidents: "Incidents",
  audits: "Audits",
  audit_observations: "Audit actions",
  audit_templates: "Audit templates",
  sterilisation_cycles: "Sterilisation",
  biomedical_waste_logs: "Biomedical waste",
  sop_documents: "SOP documents",
  products: "Products",
  product_categories: "Product categories",
  vendors: "Vendors",
  purchase_orders: "Purchase orders",
  grns: "Stock received (GRN)",
  stock_transfers: "Stock transfers",
  stock_adjustments: "Stock adjustments",
  stock_issues: "Stock issued",
  stock_requests: "Stock requests",
  shop_orders: "Shop orders",
  promos: "Promo codes",
  staff_salaries: "Salaries",
  payroll_runs: "Pay cycles",
  payslips: "Payslips",
  commission_profiles: "Incentive rules",
  commission_payouts: "Incentive payouts",
};

/** Columns never shown in a description: bulky (signatures, JSON blobs) or noise. */
const HIDDEN = new Set([
  "id", "business_id", "branch_id", "created_at", "updated_at", "signature", "evidence", "strokes", "items", "data", "details",
  "report", "summary", "sop", "results", "schema", "body", "address", "medical_history", "totals", "signoff", "file_path",
  "recipient_staff_id", "created_by", "staff_id", "patient_id", "appointment_id", "invoice_id", "consultation_id",
]);

const human = (k: string) => k.replace(/_paise$/, "").replace(/_id$/, "").replace(/_at$/, " time").replace(/_/g, " ");

function show(v: unknown, key: string): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "number") return key.endsWith("_paise") ? `₹${(v / 100).toLocaleString("en-IN")}` : String(v);
  if (typeof v === "string") {
    if (/^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-/.test(v)) return "(linked record)";
    return v.length > 60 ? `${v.slice(0, 57)}…` : v;
  }
  return "(details)";
}

export type ActivityRow = { action: string; table_name: string; before: unknown; after: unknown };

/** "Changed Appointments · status: confirmed → checked_in" style parts. */
export function describe(r: ActivityRow) {
  const verb = r.action === "INSERT" ? "Added" : r.action === "UPDATE" ? "Changed" : "Removed";
  const area = AREA_LABELS[r.table_name] ?? r.table_name.replace(/_/g, " ");
  let detail = "";
  if (r.action === "UPDATE" && r.after && typeof r.after === "object") {
    const before = (r.before ?? {}) as Record<string, unknown>;
    detail = Object.entries(r.after as Record<string, unknown>)
      .filter(([k]) => !HIDDEN.has(k))
      .slice(0, 6)
      .map(([k, v]) => `${human(k)}: ${show(before[k], k)} → ${show(v, k)}`)
      .join(" · ");
  } else {
    const row = ((r.after ?? r.before) ?? {}) as Record<string, unknown>;
    const label = row.full_name ?? row.name ?? row.title ?? row.number ?? row.ref ?? row.code ?? row.label ?? row.kind ?? row.status;
    detail = label != null && typeof label !== "object" ? show(label, "") : "";
  }
  return { verb, area, detail };
}
