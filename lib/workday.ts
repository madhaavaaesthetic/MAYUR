import "server-only";
import type { StaffContext } from "@/lib/auth/staff";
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

/**
 * Everything the top bar and sidebar need to nudge this person: start-of-day cards (punch in, their part
 * of the opening/closing checklist, machine checks), tasks newly sent to them, and which menu tabs have
 * something waiting. One parallel batch of small queries, so it costs one round trip per page.
 */
type WorkdayRow = {
  checked_in: boolean;
  templates: { id: string; kind: string; label: string; responsible: string }[];
  runs: { kind: string; signed_off_at: string | null; items: { template_id: string; done: boolean }[] }[];
  machines: { id: string; name: string }[];
  hours: { closes_at: string | null; is_closed: boolean } | null;
  new_tasks: { id: string; title: string; priority: string; created_at: string; patient: string | null }[];
  my_open: number;
  waiting: number;
  approvals: number;
  follow_ups: number;
  new_enquiries: number;
  unpaid_today: number;
  leave_pending: number;
};

export async function loadWorkday(ctx: StaffContext): Promise<Workday> {
  const supabase = await createClient();
  const branch = ctx.activeBranch ?? ctx.branches.find((b) => b.id === ctx.staff.homeBranchId) ?? ctx.branches[0] ?? null;
  const tz = "Asia/Kolkata";
  const today = zonedToday(tz);
  const nowMin = zonedParts(new Date(), tz).minutes;
  const role = ctx.staff.roleKey;

  // One call (public.my_workday) instead of 14 queries: it runs as this user, so RLS applies as before.
  const { data, error } = await supabase.rpc("my_workday", { p_branch: branch?.id ?? null, p_operator: OPERATORS.has(role) });
  if (error || !data) return { date: today, cards: [], newTasks: [], attention: [] };
  const w = data as unknown as WorkdayRow;

  const cards: WorkdayCard[] = [];
  if (branch && !w.checked_in) cards.push({ id: `attendance:${today}`, kind: "attendance", branchId: branch.id, branchName: branch.name });

  // Their lines of the clinic checklist: opening until it's signed off; closing in the last hour before closing.
  const myLines = new Set(["All staff", ...(RESPONSIBLE[role] ?? [])]);
  const closes = w.hours && !w.hours.is_closed ? w.hours.closes_at : null;
  const closeMin = closes ? Number(closes.slice(0, 2)) * 60 + Number(closes.slice(3, 5)) : null;
  let checklistPending = false;
  for (const kind of ["opening", "closing"] as const) {
    if (!branch) break;
    if (kind === "closing" && (closeMin == null || nowMin < closeMin - 60)) continue;
    const run = w.runs.find((r) => r.kind === kind);
    if (run?.signed_off_at) continue;
    const done = new Set((run?.items ?? []).filter((i) => i.done).map((i) => i.template_id));
    const items = w.templates
      .filter((t) => t.kind === kind && myLines.has(t.responsible) && !done.has(t.id))
      .map((t) => ({ templateId: t.id, label: t.label }));
    if (items.length) {
      checklistPending = true;
      cards.push({ id: `checklist:${kind}:${today}`, kind: "checklist", branchId: branch.id, checklist: kind, items });
    }
  }
  if (w.machines.length) cards.push({ id: `equipment:${today}`, kind: "equipment", machines: w.machines });

  const attention = new Set<NavKey>();
  if (w.my_open > 0) attention.add("tasks");
  if (w.waiting > 0 || w.approvals > 0) attention.add("appointments");
  if (w.follow_ups > 0) attention.add("followups");
  if (w.new_enquiries > 0) attention.add("enquiries");
  if (w.unpaid_today > 0) attention.add("billing");
  if (!w.checked_in || w.leave_pending > 0) attention.add("hr");
  if (checklistPending || w.machines.length) attention.add("operations");

  return {
    date: today,
    cards,
    newTasks: w.new_tasks.map((t) => ({ id: t.id, title: t.title, urgent: t.priority === "urgent", patient: t.patient, at: t.created_at })),
    attention: [...attention],
  };
}
