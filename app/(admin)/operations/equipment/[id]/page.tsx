import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime } from "@/lib/utils";
import { EquipmentEventForm, MachineForm } from "../../widgets";

export const metadata: Metadata = { title: "Machine" };

const EVENT_LABEL: Record<string, string> = { malfunction: "Malfunction", repair: "Repaired", service: "Service", calibration: "Calibration", retired: "Retired", note: "Note" };

/** Equipment maintenance register for one machine (SOP 6.2, 6.3): details, daily checks, events, usage. */
export default async function MachinePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("operations", "view");
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: m }, { data: checks }, { data: events }, { data: usage }] = await Promise.all([
    supabase.from("equipment").select("*, branches(name)").eq("id", id).maybeSingle(),
    supabase.from("equipment_daily_checks").select("id, check_date, ok, note, staff_profiles(full_name)").eq("equipment_id", id).order("check_date", { ascending: false }).limit(30),
    supabase.from("equipment_events").select("id, kind, detail, vendor, cost_paise, performed_on, staff_profiles(full_name)").eq("equipment_id", id).order("performed_on", { ascending: false }).limit(50),
    supabase.from("treatment_records").select("id, procedure_name, performer_name, performed_at").eq("equipment_id", id).order("performed_at", { ascending: false }).limit(30),
  ]);
  if (!m) notFound();
  const approver = can(ctx, "operations", "approve");
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        eyebrow={`Equipment register · ${(m.branches as { name: string } | null)?.name ?? ""}`}
        title={m.name}
        actions={
          <Link href="/operations?tab=equipment" className="text-sm font-semibold text-peacock hover:underline">
            ← Equipment
          </Link>
        }
      />
      <Card className="mb-5 flex flex-wrap items-start gap-4 p-5">
        <dl className="grid flex-1 gap-3 text-sm sm:grid-cols-3">
          {[
            ["Status", m.status === "in_service" ? "In service" : m.status === "retired" ? "Retired" : "Out of service"],
            ["Type", m.kind],
            ["Serial no.", m.serial_no],
            ["Manufacturer / model", [m.manufacturer, m.model].filter(Boolean).join(" ")],
            ["Installed", m.installed_on ? formatDate(m.installed_on) : null],
            ["Service provider", m.service_vendor],
            ["Last service", m.last_service_on ? `${formatDate(m.last_service_on)}${m.service_interval_days ? ` · every ${m.service_interval_days} days` : ""}` : m.service_interval_days ? `every ${m.service_interval_days} days` : null],
            ["Last calibration", m.last_calibration_on ? `${formatDate(m.last_calibration_on)}${m.calibration_interval_days ? ` · every ${m.calibration_interval_days} days` : ""}` : m.calibration_interval_days ? `every ${m.calibration_interval_days} days` : null],
          ].map(([k, v]) => (
            <div key={k as string}>
              <dt className="text-xs text-text-muted">{k}</dt>
              <dd className="mt-0.5">{v || "—"}</dd>
            </div>
          ))}
        </dl>
        {approver && (
          <MachineForm
            branchId={m.branch_id}
            equipmentId={m.id}
            initial={{
              name: m.name,
              kind: m.kind ?? "",
              serialNo: m.serial_no ?? "",
              manufacturer: m.manufacturer ?? "",
              model: m.model ?? "",
              installedOn: m.installed_on ?? "",
              serviceIntervalDays: m.service_interval_days ? String(m.service_interval_days) : "",
              calibrationIntervalDays: m.calibration_interval_days ? String(m.calibration_interval_days) : "",
              serviceVendor: m.service_vendor ?? "",
            }}
          />
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title="Add to the register" eyebrow="Service, calibration, malfunction, repair" />
          <div className="p-5">
            <EquipmentEventForm equipmentId={m.id} canApprove={approver} outOfService={m.status === "out_of_service"} />
          </div>
          <ul className="divide-y divide-border border-t border-border">
            {(events ?? []).map((e) => (
              <li key={e.id} className="px-5 py-2.5 text-sm">
                <Badge tone={e.kind === "malfunction" ? "danger" : e.kind === "repair" ? "success" : "neutral"}>{EVENT_LABEL[e.kind] ?? e.kind}</Badge> {formatDate(e.performed_on)}
                <p className="mt-1 whitespace-pre-wrap">{e.detail}</p>
                <p className="text-xs text-text-muted">
                  {(e.staff_profiles as { full_name: string } | null)?.full_name}
                  {e.vendor ? ` · ${e.vendor}` : ""}
                  {e.cost_paise ? ` · ${formatINR(e.cost_paise)}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </Card>
        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title="Daily checks" />
            <ul className="divide-y divide-border">
              {(checks ?? []).map((c) => (
                <li key={c.id} className="flex items-center gap-3 px-5 py-2 text-sm">
                  <Badge tone={c.ok ? "success" : "danger"}>{c.ok ? "OK" : "Failed"}</Badge>
                  <span className="flex-1">
                    {formatDate(c.check_date)} · {(c.staff_profiles as { full_name: string } | null)?.full_name}
                    {c.note ? ` · ${c.note}` : ""}
                  </span>
                </li>
              ))}
              {!checks?.length && <li className="px-5 py-3 text-sm text-text-muted">No checks yet.</li>}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Usage log" eyebrow="From treatment records" />
            <ul className="divide-y divide-border">
              {(usage ?? []).map((u) => (
                <li key={u.id} className="px-5 py-2 text-sm">
                  {u.procedure_name} · {u.performer_name} <span className="text-xs text-text-muted">· {formatDateTime(u.performed_at)}</span>
                </li>
              ))}
              {!usage?.length && <li className="px-5 py-3 text-sm text-text-muted">Not used yet.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}
