import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";
import { requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Audit log" };

const TABLE_LABELS: Record<string, string> = {
  patients: "Patients",
  patient_family: "Family links",
  staff_profiles: "Staff",
  staff_branches: "Staff branches",
  role_permissions: "Permissions",
  branches: "Branches",
  businesses: "Business",
  rooms: "Rooms",
  equipment: "Equipment",
  working_hours: "Hours",
  working_hour_breaks: "Breaks",
  holidays: "Holidays",
  services: "Services",
  service_branch_prices: "Service prices",
  packages: "Packages",
  package_branch_prices: "Package prices",
  discount_caps: "Discount caps",
  settings: "Settings",
  data_requests: "Data requests",
  appointments: "Appointments",
  care_tasks: "Tasks",
  consultations: "Consultations",
  consultation_templates: "Rx templates",
  prescriptions: "Prescriptions",
  treatment_plans: "Treatment plans",
  treatment_records: "Treatment records",
  photos: "Photos",
  consent_documents: "Consent forms",
  consent_acceptances: "Consent signatures",
  emi_plans: "EMI plans",
  emi_installments: "EMI instalments",
  invoice_revisions: "Invoice edits",
  staff_salaries: "Staff salaries",
  payroll_runs: "Pay cycles",
  payslips: "Payslips",
  package_instances: "Packages sold",
  invoices: "Invoices",
  payments: "Payments",
  payment_links: "Payment links",
  credit_notes: "Credit notes",
  wallet_transactions: "Wallet",
  day_closures: "Day close",
  enquiries: "Enquiries",
  quotations: "Quotations",
  complaints: "Complaints",
  incidents: "Incidents",
  products: "Products",
  purchase_orders: "Purchase orders",
  grns: "Stock received (GRN)",
  stock_transfers: "Stock transfers",
  shop_orders: "Shop orders",
  promos: "Promo codes",
  commission_profiles: "Incentive rules",
  commission_payouts: "Incentive payouts",
};

function summarize(action: string, before: unknown, after: unknown) {
  if (action === "UPDATE" && after && typeof after === "object") {
    return Object.entries(after as Record<string, unknown>)
      .map(([k, v]) => `${k}: ${JSON.stringify((before as Record<string, unknown>)?.[k])} → ${JSON.stringify(v)}`)
      .join("; ");
  }
  const row = (after ?? before) as Record<string, unknown> | null;
  if (!row) return "";
  const label = row.full_name ?? row.name ?? row.label ?? row.key ?? row.code;
  return label ? String(label) : "";
}

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ table?: string; branch?: string }> }) {
  const ctx = await requireStaff();
  if (!ctx.isSuperAdmin) redirect("/dashboard?denied=1");
  const { table = "", branch = "" } = await searchParams;

  const supabase = await createClient();
  let query = supabase
    .from("audit_logs")
    .select("id, at, action, table_name, row_id, branch_id, before, after, actor_staff_id")
    .order("at", { ascending: false })
    .limit(200);
  if (table) query = query.eq("table_name", table);
  if (branch) query = query.eq("branch_id", branch);
  const { data: rows } = await query;

  const actorIds = [...new Set((rows ?? []).map((r) => r.actor_staff_id).filter(Boolean))] as string[];
  const { data: actors } = actorIds.length ? await supabase.from("staff_profiles").select("id, full_name").in("id", actorIds) : { data: [] };
  const actorName = new Map((actors ?? []).map((a) => [a.id, a.full_name]));
  const branchCode = new Map(ctx.branches.map((b) => [b.id, b.code]));

  return (
    <>
      <PageHeader eyebrow="Super admin" title="Audit log" />
      <Card>
        <form className="flex flex-wrap items-end gap-3 border-b border-border p-4">
          <Select name="table" defaultValue={table} aria-label="Area" className="w-48">
            <option value="">All areas</option>
            {Object.entries(TABLE_LABELS).sort((a, b) => a[1].localeCompare(b[1])).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Select name="branch" defaultValue={branch} aria-label="Branch" className="w-48">
            <option value="">All branches</option>
            {ctx.branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
          <button type="submit" className={buttonClass("secondary")}>
            Filter
          </button>
          <span className="ml-auto text-xs text-text-muted">Latest 200 changes · entries can&apos;t be edited or deleted</span>
        </form>
        {rows && rows.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-sunken text-left">
                <tr className="eyebrow !text-[11px]">
                  <th className="px-5 py-3 font-semibold">When</th>
                  <th className="px-5 py-3 font-semibold">Who</th>
                  <th className="px-5 py-3 font-semibold">What</th>
                  <th className="px-5 py-3 font-semibold">Branch</th>
                  <th className="px-5 py-3 font-semibold">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((r) => (
                  <tr key={r.id} className="align-top hover:bg-shell">
                    <td className="whitespace-nowrap px-5 py-2.5 text-text-muted">{formatDateTime(r.at)}</td>
                    <td className="whitespace-nowrap px-5 py-2.5">{(r.actor_staff_id && actorName.get(r.actor_staff_id)) ?? <span className="text-text-muted">System / setup</span>}</td>
                    <td className="whitespace-nowrap px-5 py-2.5">
                      <Badge tone={r.action === "DELETE" ? "danger" : r.action === "INSERT" ? "success" : "info"}>
                        {r.action === "INSERT" ? "Added" : r.action === "UPDATE" ? "Changed" : "Removed"}
                      </Badge>{" "}
                      {TABLE_LABELS[r.table_name] ?? r.table_name}
                    </td>
                    <td className="px-5 py-2.5">{(r.branch_id && branchCode.get(r.branch_id)) ?? "—"}</td>
                    <td className="max-w-xl break-words px-5 py-2.5 text-xs text-text-muted">{summarize(r.action, r.before, r.after)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="No changes match" />
        )}
      </Card>
    </>
  );
}
