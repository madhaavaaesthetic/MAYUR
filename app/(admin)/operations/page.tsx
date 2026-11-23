import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Phone, Siren } from "lucide-react";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { zonedToday } from "@/lib/time";
import { cn, formatDate, formatDateTime } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";
import {
  ChecklistCard,
  EmergencyContactForm,
  EquipmentCheckForm,
  IssueActions,
  IssueForm,
  MachineForm,
  SterilisationForm,
  StockRequestForm,
  WasteForm,
  type ChecklistItem,
} from "./widgets";

export const metadata: Metadata = { title: "Operations" };

const TABS = [
  { key: "today", label: "Today" },
  { key: "equipment", label: "Equipment" },
  { key: "registers", label: "Registers" },
  { key: "issues", label: "Issues & requests" },
  { key: "emergency", label: "Emergency" },
] as const;
const KIND_TITLE = { opening: "Opening checklist", midday: "Midday", closing: "Closing checklist" } as const;
const WASTE_DOT: Record<string, string> = { yellow: "bg-yellow-400", red: "bg-red-500", white: "bg-white border border-border", blue: "bg-blue-500", general: "bg-gray-400" };

/** SOP daily operations: checklists, equipment register, sterilisation & waste registers, issues, emergency. */
export default async function OperationsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const ctx = await requirePermission("operations", "view");
  const { tab = "today" } = await searchParams;
  const current = TABS.find((t) => t.key === tab) ?? TABS[0];
  const branch = ctx.activeBranch ?? ctx.branches.find((b) => b.id === ctx.staff.homeBranchId) ?? ctx.branches[0];
  if (!branch) return <EmptyState title="No branch" />;
  const today = zonedToday("Asia/Kolkata");
  const approver = can(ctx, "operations", "approve");
  const supabase = await createClient();

  const { data: machines } = await supabase.from("equipment").select("id, name, kind, status").eq("branch_id", branch.id).eq("is_active", true).order("name");

  return (
    <>
      <PageHeader
        eyebrow={`Operations · ${branch.name}`}
        title="Daily operations"
        actions={
          <Link href="/operations?tab=emergency" className="inline-flex items-center gap-1.5 rounded-full bg-destructive px-4 py-2 text-sm font-semibold text-white">
            <Siren className="size-4" aria-hidden /> Emergency
          </Link>
        }
      />
      {!ctx.activeBranch && ctx.branches.length > 1 && <p className="-mt-3 mb-4 text-sm text-text-muted">Showing {branch.name}. Pick a branch in the top bar to see another.</p>}
      <nav className="mb-5 flex flex-wrap gap-x-1 border-b border-border" aria-label="Operations">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/operations?tab=${t.key}`}
            className={cn("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold", current.key === t.key ? "border-primary text-text" : "border-transparent text-text-muted hover:text-text")}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {current.key === "today" && <TodayTab branchId={branch.id} today={today} approver={approver} />}
      {current.key === "equipment" && <EquipmentTab branchId={branch.id} today={today} approver={approver} machines={machines ?? []} />}
      {current.key === "registers" && <RegistersTab branchId={branch.id} today={today} canSterilise={can(ctx, "clinical", "treat") || approver} />}
      {current.key === "issues" && <IssuesTab branchId={branch.id} approver={approver} machines={machines ?? []} />}
      {current.key === "emergency" && <EmergencyTab branchId={branch.id} approver={approver} />}
    </>
  );
}

async function TodayTab({ branchId, today, approver }: { branchId: string; today: string; approver: boolean }) {
  const supabase = await createClient();
  const [{ data: templates }, { data: runs }] = await Promise.all([
    supabase.from("checklist_templates").select("id, kind, label, responsible, sort").eq("is_active", true).order("sort"),
    supabase
      .from("checklist_runs")
      .select("id, kind, signed_off_at, signer:staff_profiles!checklist_runs_signed_off_by_fkey(full_name), checklist_run_items(template_id, done, note, staff_profiles(full_name))")
      .eq("branch_id", branchId)
      .eq("run_date", today),
  ]);
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {(["opening", "midday", "closing"] as const).map((k) => {
        const run = (runs ?? []).find((r) => r.kind === k);
        const items: ChecklistItem[] = (templates ?? [])
          .filter((t) => t.kind === k)
          .map((t) => {
            const it = ((run?.checklist_run_items ?? []) as { template_id: string; done: boolean; note: string | null; staff_profiles: { full_name: string } | null }[]).find((i) => i.template_id === t.id);
            return { templateId: t.id, label: t.label, responsible: t.responsible, done: !!it?.done, doneBy: it?.staff_profiles?.full_name ?? null, note: it?.note ?? null };
          });
        const signer = (run?.signer as { full_name: string } | null)?.full_name;
        return (
          <ChecklistCard
            key={k}
            branchId={branchId}
            kind={k}
            title={KIND_TITLE[k]}
            items={items}
            signedOff={run?.signed_off_at ? `${signer ?? "Center Head"}, ${formatDateTime(run.signed_off_at)}` : null}
            canSignOff={approver}
          />
        );
      })}
      <p className="text-xs text-text-muted lg:col-span-3">The closing checklist must be signed off by the Center Head before the day can be closed in Billing (SOP 12.2, 10.3).</p>
    </div>
  );
}

async function EquipmentTab({ branchId, today, approver, machines }: { branchId: string; today: string; approver: boolean; machines: { id: string; name: string; kind: string | null; status: string }[] }) {
  const supabase = await createClient();
  const [{ data: checks }, { data: due }] = await Promise.all([
    supabase.from("equipment_daily_checks").select("equipment_id, ok, staff_profiles(full_name)").eq("branch_id", branchId).eq("check_date", today),
    supabase.from("equipment_due").select("id, service_due_on, calibration_due_on").eq("branch_id", branchId),
  ]);
  const checkOf = new Map((checks ?? []).map((c) => [c.equipment_id, c]));
  const dueOf = new Map((due ?? []).map((d) => [d.id, d]));
  return (
    <Card>
      <CardHeader title={`${machines.length} machine${machines.length === 1 ? "" : "s"}`} eyebrow="Daily equipment checklist before first use (SOP 6.1) · only trained staff operate machines" actions={approver && <MachineForm branchId={branchId} />} />
      {machines.length ? (
        <ul className="divide-y divide-border">
          {machines.map((m) => {
            const c = checkOf.get(m.id);
            const d = dueOf.get(m.id);
            const overdue = (x: string | null | undefined) => !!x && x <= today;
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <Link href={`/operations/equipment/${m.id}`} className="font-semibold text-text hover:underline">
                    {m.name}
                  </Link>
                  <p className="text-xs text-text-muted">
                    {m.kind ?? "No type"}
                    {d?.service_due_on ? ` · service ${overdue(d.service_due_on) ? "OVERDUE" : "due"} ${formatDate(d.service_due_on)}` : ""}
                    {d?.calibration_due_on ? ` · calibration ${overdue(d.calibration_due_on) ? "OVERDUE" : "due"} ${formatDate(d.calibration_due_on)}` : ""}
                  </p>
                </div>
                {m.status !== "in_service" ? (
                  <>
                    <Badge tone="danger">Out of service</Badge>
                    {approver && (
                      <Link href={`/operations/equipment/${m.id}`} className={buttonClass("secondary", "sm")}>
                        Mark repaired →
                      </Link>
                    )}
                  </>
                ) : c ? (
                  <Badge tone={c.ok ? "success" : "danger"}>Checked today · {(c.staff_profiles as { full_name: string } | null)?.full_name}</Badge>
                ) : (
                  <Badge tone="warning">Not checked today</Badge>
                )}
                {m.status === "in_service" && <EquipmentCheckForm equipmentId={m.id} done={!!c} />}
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title="No machines in the register">{approver ? "Add each machine with its service and calibration intervals." : "Ask the Center Head to add the branch's machines."}</EmptyState>
      )}
    </Card>
  );
}

async function RegistersTab({ branchId, today, canSterilise }: { branchId: string; today: string; canSterilise: boolean }) {
  const supabase = await createClient();
  const [{ data: cycles }, { data: waste }] = await Promise.all([
    supabase.from("sterilisation_cycles").select("id, cycle_no, method, load_description, sterilised_at, expires_on, indicator_ok, staff_profiles(full_name)").eq("branch_id", branchId).order("sterilised_at", { ascending: false }).limit(30),
    supabase.from("biomedical_waste_logs").select("id, log_date, category, quantity_kg, bags, handed_to, manifest_no, staff_profiles(full_name)").eq("branch_id", branchId).order("log_date", { ascending: false }).limit(30),
  ]);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Sterilisation register" eyebrow="SOP 5.3 · check pack and expiry before use; never reuse single-use items" />
        <div className="p-5">{canSterilise ? <SterilisationForm branchId={branchId} /> : <p className="text-sm text-text-muted">Clinical staff record sterilisation cycles.</p>}</div>
        <ul className="divide-y divide-border border-t border-border">
          {(cycles ?? []).map((c) => (
            <li key={c.id} className="px-5 py-2.5 text-sm">
              <span className="font-mono font-semibold">{c.cycle_no}</span> · {c.load_description}
              <span className="block text-xs text-text-muted">
                {c.method.replace("_", " ")} · {formatDateTime(c.sterilised_at)} · use before {formatDate(c.expires_on)}
                {c.expires_on < today ? " (EXPIRED)" : ""} · {c.indicator_ok ? "indicator passed" : "INDICATOR FAILED"} · {(c.staff_profiles as { full_name: string } | null)?.full_name}
              </span>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardHeader title="Biomedical waste register" eyebrow="SOP 5.4 · segregate at source, colour-coded, authorised agency only" />
        <div className="p-5">
          <WasteForm branchId={branchId} today={today} />
        </div>
        <ul className="divide-y divide-border border-t border-border">
          {(waste ?? []).map((w) => (
            <li key={w.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
              <span className={cn("size-3 shrink-0 rounded-full", WASTE_DOT[w.category])} aria-hidden />
              <span className="flex-1">
                {formatDate(w.log_date)} · {w.category} · {Number(w.quantity_kg)} kg{w.bags ? ` · ${w.bags} bag(s)` : ""}
                <span className="block text-xs text-text-muted">
                  {w.handed_to ? `Handed to ${w.handed_to}` : "Not yet handed over"}
                  {w.manifest_no ? ` · manifest ${w.manifest_no}` : ""} · {(w.staff_profiles as { full_name: string } | null)?.full_name}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

async function IssuesTab({ branchId, approver, machines }: { branchId: string; approver: boolean; machines: { id: string; name: string }[] }) {
  const supabase = await createClient();
  const [{ data: issues }, { data: requests }] = await Promise.all([
    supabase
      .from("staff_issue_reports")
      .select("id, kind, description, status, resolution, created_at, equipment(id, name, status), reporter:staff_profiles!staff_issue_reports_reported_by_fkey(full_name)")
      .eq("branch_id", branchId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("stock_requests").select("id, items, status, handled_note, created_at, requester:staff_profiles!stock_requests_requested_by_fkey(full_name)").eq("branch_id", branchId).order("created_at", { ascending: false }).limit(30),
  ]);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Report an issue" eyebrow="Damage, malfunction, shortage or concern — goes to the Center Head" />
        <div className="p-5">
          <IssueForm branchId={branchId} machines={machines} />
        </div>
        <ul className="divide-y divide-border border-t border-border">
          {(issues ?? []).map((i) => (
            <li key={i.id} className="px-5 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={i.status === "resolved" ? "success" : i.status === "acknowledged" ? "info" : "warning"}>{i.status}</Badge>
                <span className="font-semibold capitalize">{i.kind}</span>
                {(i.equipment as { name: string } | null)?.name && <span className="text-text-muted">· {(i.equipment as { name: string }).name}</span>}
                {approver && (i.equipment as { status: string } | null)?.status === "out_of_service" && (
                  <Link href={`/operations/equipment/${(i.equipment as { id: string }).id}`} className={buttonClass("secondary", "xs", "ml-auto")}>
                    Machine out of service · mark repaired →
                  </Link>
                )}
              </div>
              <p className="mt-1 whitespace-pre-wrap">{i.description}</p>
              <p className="text-xs text-text-muted">
                {(i.reporter as { full_name: string } | null)?.full_name} · {formatDateTime(i.created_at)}
                {i.resolution ? ` · ${i.resolution}` : ""}
              </p>
              {approver && <IssueActions issueId={i.id} status={i.status} />}
            </li>
          ))}
          {!issues?.length && <li className="px-5 py-3 text-sm text-text-muted">{approver ? "No issues reported." : "Your reports appear here."}</li>}
        </ul>
      </Card>
      <Card>
        <CardHeader title="Request stock" eyebrow="Stock requirement → purchase approval → receipt (SOP 7.2)" />
        <div className="p-5">
          <StockRequestForm branchId={branchId} />
        </div>
        <ul className="divide-y divide-border border-t border-border">
          {(requests ?? []).map((r) => (
            <li key={r.id} className="px-5 py-2.5 text-sm">
              <Badge tone={r.status === "open" ? "warning" : r.status === "rejected" ? "danger" : "success"}>{r.status}</Badge>{" "}
              {(r.items as { name: string; qty: string }[]).map((x) => `${x.name}${x.qty ? ` ×${x.qty}` : ""}`).join(", ")}
              <span className="block text-xs text-text-muted">
                {(r.requester as { full_name: string } | null)?.full_name} · {formatDateTime(r.created_at)}
                {r.handled_note ? ` · ${r.handled_note}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

async function EmergencyTab({ branchId, approver }: { branchId: string; approver: boolean }) {
  const supabase = await createClient();
  const [{ data: contacts }, { data: protocol }] = await Promise.all([
    supabase.from("branch_emergency_contacts").select("id, kind, label, phone").eq("branch_id", branchId).order("sort"),
    supabase.from("settings").select("value").is("branch_id", null).eq("key", "emergency.protocol").maybeSingle(),
  ]);
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.2fr]">
      <Card className="border-destructive/40">
        <CardHeader title="Emergency numbers" eyebrow="SOP 5.5" />
        <ul className="divide-y divide-border">
          {(contacts ?? []).map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <Phone className="size-4 text-destructive" aria-hidden />
              <span className="flex-1">
                <span className="font-semibold">{c.label}</span>
                <span className="block text-xs capitalize text-text-muted">{c.kind === "doctor" ? "Doctor on call" : c.kind}</span>
              </span>
              <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="font-mono text-lg font-semibold text-destructive">
                {c.phone}
              </a>
              {approver && <EmergencyContactForm branchId={branchId} initial={c} />}
            </li>
          ))}
          {!contacts?.length && <li className="px-5 py-3 text-sm text-text-muted">No numbers yet. {approver ? "Add the ambulance, nearest hospital and doctor on call." : "Ask the Center Head to add them."}</li>}
        </ul>
        {approver && (
          <div className="border-t border-border p-5">
            <EmergencyContactForm branchId={branchId} />
          </div>
        )}
      </Card>
      <Card>
        <CardHeader title="Emergency protocol" />
        <p className="whitespace-pre-wrap p-5 text-sm leading-relaxed">{typeof protocol?.value === "string" ? protocol.value : ""}</p>
        <p className="px-5 pb-5 text-xs text-text-muted">
          Record the incident in <Link href="/quality?tab=incidents" className="font-semibold text-primary hover:underline">Quality → Incidents</Link>. Check emergency supplies every morning (opening checklist).
        </p>
      </Card>
    </div>
  );
}
