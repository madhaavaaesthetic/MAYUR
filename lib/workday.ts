import "server-only";
import { can, type StaffContext } from "@/lib/auth/staff";
import type { NavKey } from "@/components/layout/sidebar";
import { createClient } from "@/lib/supabase/server";
import { zonedParts, zonedToday } from "@/lib/time";

/** A start-of-day card shown top right until its Done button is pressed (or the work is done). */
export type WorkdayCard =
  | { id: string; kind: "attendance"; branchId: string; branchName: string }
  | { id: string; kind: "checklist"; branchId: string; checklist: "opening" | "closing"; items: { templateId: string; label: string }[] }
  | { id: string; kind: "equipment"; machines: { id: string; name: string }[] };

export type NewTask = { id: string; title: string; urgent: boolean; patient: string | null; at: string };

export type Workday = { date: string; cards: WorkdayCard[]; newTasks: NewTask[]; attention: NavKey[] };

/**
 * Which checklist lines (by their "responsible" column) each role answers for. "All staff" lines go to
 * everyone. Lines with no matching role (e.g. housekeeping) stay on the Operations page for the manager.
 */
const RESPONSIBLE: Record<string, string[]> = {
  super_admin: ["Manager", "Manager / Accounts", "Authorised Person"],
  branch_manager: ["Manager", "Manager / Accounts", "Authorised Person", "Authorised Staff"],
  front_desk: ["Front Office"],
  doctor: ["Clinical Team"],
  therapist: ["Clinical Team", "Assigned Operator", "Clinical / Housekeeping"],
  technician: ["Clinical Team", "Assigned Operator", "Clinical / Housekeeping"],
  pharmacist: ["Inventory In-charge", "Authorised Staff"],
  accountant: ["Manager / Accounts"],
  counsellor: [],
  hr_admin: [],
};
/** Roles that run the machines and do the daily equipment check before the first session. */
const OPERATORS = new Set(["technician", "therapist"]);
const ACTIVE_ENQUIRY = ["new", "contacted", "consulted", "quoted", "negotiation"];

/**
 * Everything the top bar and sidebar need to nudge this person: start-of-day cards (punch in, their part
 * of the opening/closing checklist, machine checks), tasks newly sent to them, and which menu tabs have
 * something waiting. One parallel batch of small queries, so it costs one round trip per page.
 */
export async function loadWorkday(ctx: StaffContext): Promise<Workday> {
  const supabase = await createClient();
  const branch = ctx.activeBranch ?? ctx.branches.find((b) => b.id === ctx.staff.homeBranchId) ?? ctx.branches[0] ?? null;
  const tz = "Asia/Kolkata";
  const today = zonedToday(tz);
  const nowMin = zonedParts(new Date(), tz).minutes;
  const me = ctx.staff.id;
  const role = ctx.staff.roleKey;
  const mineFilter = `assigned_staff_id.eq.${me},and(assigned_staff_id.is.null,assigned_role.eq.${role})`;
  const since = new Date(Date.now() - 3 * 86400000).toISOString();
  const operator = OPERATORS.has(role);
  const none = Promise.resolve({ data: null, count: 0 });

  const [attendance, templates, runs, machines, checks, hours, newTasks, myOpen, waiting, approvals, followUps, newEnquiries, unpaid, leave] = await Promise.all([
    branch ? supabase.from("staff_attendance").select("id").eq("staff_id", me).eq("work_date", today).maybeSingle() : none,
    supabase.from("checklist_templates").select("id, kind, label, responsible, sort").eq("is_active", true).in("kind", ["opening", "closing"]).order("sort"),
    branch ? supabase.from("checklist_runs").select("kind, signed_off_at, checklist_run_items(template_id, done)").eq("branch_id", branch.id).eq("run_date", today) : none,
    branch && operator ? supabase.from("equipment").select("id, name").eq("branch_id", branch.id).eq("is_active", true).eq("status", "in_service").order("name") : none,
    branch && operator ? supabase.from("equipment_daily_checks").select("equipment_id").eq("branch_id", branch.id).eq("check_date", today) : none,
    branch ? supabase.from("working_hours").select("closes_at, is_closed").eq("branch_id", branch.id).eq("weekday", new Date(`${today}T12:00:00Z`).getUTCDay()).maybeSingle() : none,
    supabase
      .from("care_tasks")
      .select("id, title, priority, created_at, patients(full_name)")
      .eq("status", "open")
      .or(mineFilter)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(5),
    supabase.from("care_tasks").select("id", { count: "exact", head: true }).in("status", ["open", "in_progress"]).or(mineFilter),
    can(ctx, "appointments", "view") && branch
      ? supabase.from("appointments").select("id", { count: "exact", head: true }).eq("branch_id", branch.id).eq("status", "checked_in").gte("starts_at", `${today}T00:00:00+05:30`)
      : none,
    can(ctx, "appointments", "approve") ? supabase.from("appointments").select("id", { count: "exact", head: true }).eq("needs_approval", true).neq("status", "cancelled") : none,
    can(ctx, "enquiries", "view")
      ? supabase.from("enquiries").select("id", { count: "exact", head: true }).in("status", ACTIVE_ENQUIRY).lte("next_follow_up", today)
      : none,
    can(ctx, "enquiries", "view") ? supabase.from("enquiries").select("id", { count: "exact", head: true }).eq("status", "new") : none,
    can(ctx, "billing", "view") && branch
      ? supabase.from("invoices").select("id", { count: "exact", head: true }).eq("branch_id", branch.id).in("status", ["unpaid", "partial"]).eq("invoice_date", today)
      : none,
    can(ctx, "hr", "approve") ? supabase.from("leave_requests").select("id", { count: "exact", head: true }).eq("status", "pending").neq("staff_id", me) : none,
  ]);

  const cards: WorkdayCard[] = [];
  const checkedIn = !!attendance.data;
  if (branch && !checkedIn) cards.push({ id: `attendance:${today}`, kind: "attendance", branchId: branch.id, branchName: branch.name });

  // Their lines of the clinic checklist: opening until it's signed off; closing in the last hour before closing.
  const myLines = new Set(["All staff", ...(RESPONSIBLE[role] ?? [])]);
  const runRows = (runs.data ?? []) as { kind: string; signed_off_at: string | null; checklist_run_items: { template_id: string; done: boolean }[] }[];
  const closes = hours.data && !(hours.data as { is_closed: boolean }).is_closed ? (hours.data as { closes_at: string | null }).closes_at : null;
  const closeMin = closes ? Number(closes.slice(0, 2)) * 60 + Number(closes.slice(3, 5)) : null;
  let checklistPending = false;
  for (const kind of ["opening", "closing"] as const) {
    if (!branch) break;
    if (kind === "closing" && (closeMin == null || nowMin < closeMin - 60)) continue;
    const run = runRows.find((r) => r.kind === kind);
    if (run?.signed_off_at) continue;
    const done = new Set((run?.checklist_run_items ?? []).filter((i) => i.done).map((i) => i.template_id));
    const items = (templates.data ?? [])
      .filter((t) => t.kind === kind && myLines.has(t.responsible) && !done.has(t.id))
      .map((t) => ({ templateId: t.id, label: t.label }));
    if (items.length) {
      checklistPending = true;
      cards.push({ id: `checklist:${kind}:${today}`, kind: "checklist", branchId: branch.id, checklist: kind, items });
    }
  }

  const checkedMachines = new Set(((checks.data ?? []) as { equipment_id: string }[]).map((c) => c.equipment_id));
  const toCheck = ((machines.data ?? []) as { id: string; name: string }[]).filter((m) => !checkedMachines.has(m.id));
  if (toCheck.length) cards.push({ id: `equipment:${today}`, kind: "equipment", machines: toCheck });

  const attention = new Set<NavKey>();
  if ((myOpen.count ?? 0) > 0) attention.add("tasks");
  if ((waiting.count ?? 0) > 0 || (approvals.count ?? 0) > 0) attention.add("appointments");
  if ((followUps.count ?? 0) > 0) attention.add("followups");
  if ((newEnquiries.count ?? 0) > 0) attention.add("enquiries");
  if ((unpaid.count ?? 0) > 0) attention.add("billing");
  if (!checkedIn || (leave.count ?? 0) > 0) attention.add("hr");
  if (checklistPending || toCheck.length) attention.add("operations");

  return {
    date: today,
    cards,
    newTasks: ((newTasks.data ?? []) as { id: string; title: string; priority: string; created_at: string; patients: { full_name: string } | null }[]).map((t) => ({
      id: t.id,
      title: t.title,
      urgent: t.priority === "urgent",
      patient: t.patients?.full_name ?? null,
      at: t.created_at,
    })),
    attention: [...attention],
  };
}
