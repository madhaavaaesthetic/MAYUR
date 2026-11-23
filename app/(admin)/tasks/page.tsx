import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/card";
import { TASK_KINDS, TASK_ROLES, TASK_STATUSES, type TaskKind, type TaskStatus } from "@/config/tasks";
import { requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Tasks" };

const VIEWS = [
  { key: "mine", label: "For me" },
  { key: "requested", label: "Requested by me" },
  { key: "branch", label: "Whole branch" },
  { key: "done", label: "Done" },
] as const;

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const ctx = await requireStaff();
  const { view: v } = await searchParams;
  const view = VIEWS.some((x) => x.key === v) ? (v as (typeof VIEWS)[number]["key"]) : "mine";
  const supabase = await createClient();

  let q = supabase
    .from("care_tasks")
    .select(
      "id, kind, title, status, priority, due_at, created_at, completed_at, assigned_role, patients(full_name, code), assignee:staff_profiles!care_tasks_assigned_staff_id_fkey(full_name), creator:staff_profiles!care_tasks_created_by_fkey(full_name), branches(code)",
    )
    .order("priority", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);
  if (ctx.activeBranch) q = q.eq("branch_id", ctx.activeBranch.id);
  if (view === "mine") q = q.in("status", ["open", "in_progress"]).or(`assigned_staff_id.eq.${ctx.staff.id},and(assigned_staff_id.is.null,assigned_role.eq.${ctx.staff.roleKey})`);
  else if (view === "requested") q = q.eq("created_by", ctx.staff.id).neq("status", "cancelled");
  else if (view === "branch") q = q.in("status", ["open", "in_progress"]);
  else q = q.eq("status", "done");
  const { data: tasks } = await q;

  return (
    <>
      <PageHeader eyebrow={ctx.activeBranch ? ctx.activeBranch.name : "All your branches"} title="Tasks" />
      <div className="mb-4 flex flex-wrap gap-1 rounded-full bg-surface-sunken p-1 text-sm sm:w-fit">
        {VIEWS.map((x) => (
          <Link key={x.key} href={`/tasks?view=${x.key}`} className={cn("rounded-full px-3.5 py-1 font-semibold", view === x.key ? "bg-surface text-text shadow-sm" : "text-text-muted")}>
            {x.label}
          </Link>
        ))}
      </div>
      <Card>
        {tasks && tasks.length ? (
          <ul className="divide-y divide-border">
            {tasks.map((t) => {
              const st = TASK_STATUSES[t.status as TaskStatus];
              const p = t.patients as { full_name: string; code: string } | null;
              const assignee = (t.assignee as { full_name: string } | null)?.full_name ?? (t.assigned_role ? TASK_ROLES[t.assigned_role as keyof typeof TASK_ROLES] ?? t.assigned_role : "—");
              const overdue = t.due_at && t.status !== "done" && new Date(t.due_at).getTime() < Date.now();
              return (
                <li key={t.id}>
                  <Link href={`/tasks/${t.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm hover:bg-shell">
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        {t.priority === "urgent" && <Badge tone="danger">Urgent</Badge>}
                        <span className="font-semibold text-text">{t.title}</span>
                      </span>
                      <span className="block text-xs text-text-muted">
                        {TASK_KINDS[t.kind as TaskKind]?.label ?? t.kind}
                        {p ? ` · ${p.full_name} (${p.code})` : ""}
                        {` · for ${assignee}`}
                        {(t.creator as { full_name: string } | null)?.full_name ? ` · from ${(t.creator as { full_name: string }).full_name}` : ""}
                        {!ctx.activeBranch ? ` · ${(t.branches as { code: string } | null)?.code ?? ""}` : ""}
                      </span>
                    </span>
                    <span className={cn("text-xs tabular-nums", overdue ? "font-semibold text-destructive" : "text-text-muted")}>
                      {t.status === "done" && t.completed_at ? `Done ${formatDateTime(t.completed_at)}` : t.due_at ? `Due ${formatDateTime(t.due_at)}` : `Since ${formatDateTime(t.created_at)}`}
                    </span>
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState title={view === "mine" ? "Nothing waiting for you" : "No tasks here"}>
            Doctors assign tasks from a consultation or an appointment; you get a notification when one is for you.
          </EmptyState>
        )}
      </Card>
    </>
  );
}
