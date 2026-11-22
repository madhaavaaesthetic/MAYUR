import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { buttonClass } from "@/components/ui/button";
import { ENQUIRY_SOURCES, ENQUIRY_STATUSES, OPEN_STATUSES, statusLabel } from "@/config/enquiries";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { zonedToday } from "@/lib/time";
import { cn, formatDate, formatPhone } from "@/lib/utils";
import { EnquiryForm } from "./widgets";

export const metadata: Metadata = { title: "Enquiries" };

const TABS = [
  { key: "pipeline", label: "Pipeline" },
  { key: "followups", label: "Follow-ups due" },
  { key: "all", label: "All enquiries" },
  { key: "new", label: "New enquiry" },
] as const;

type Row = {
  id: string;
  name: string;
  phone: string | null;
  source: string;
  interest: string;
  status: string;
  next_follow_up: string | null;
  lost_reason: string | null;
  created_at: string;
  patient_id: string | null;
  counsellor_id: string | null;
  counsellor: { full_name: string } | null;
};
const SELECT = "id, name, phone, source, interest, status, next_follow_up, lost_reason, created_at, patient_id, counsellor_id, counsellor:staff_profiles!enquiries_counsellor_id_fkey(full_name)";

/** PRD §6.6 enquiry pipeline + SOP 6.2: every enquiry recorded, owned by a counsellor, with a follow-up date. */
export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<{ tab?: string; mine?: string; q?: string; status?: string }> }) {
  const ctx = await requirePermission("enquiries", "view");
  const sp = await searchParams;
  const current = TABS.find((t) => t.key === sp.tab) ?? TABS[0];
  const branch = ctx.activeBranch ?? ctx.branches.find((b) => b.id === ctx.staff.homeBranchId) ?? ctx.branches[0];
  if (!branch) return <EmptyState title="No branch" />;
  const supabase = await createClient();
  const today = zonedToday("Asia/Kolkata");
  const monthStart = `${today.slice(0, 7)}-01`;
  const mine = sp.mine === "1";

  const [{ data: open }, { data: closed }, { data: counsellors }, { data: services }] = await Promise.all([
    supabase.from("enquiries").select(SELECT).eq("branch_id", branch.id).in("status", OPEN_STATUSES).order("next_follow_up", { ascending: true, nullsFirst: false }).limit(400),
    supabase.from("enquiries").select("id, status, closed_at").eq("branch_id", branch.id).in("status", ["won", "lost"]).gte("closed_at", monthStart),
    supabase.from("staff_profiles").select("id, full_name, role_key").eq("is_active", true).in("role_key", ["counsellor", "branch_manager", "super_admin"]).order("full_name"),
    supabase.from("services").select("id, name").eq("is_active", true).order("name"),
  ]);
  const rows = ((open ?? []) as unknown as Row[]).filter((r) => !mine || r.counsellor_id === ctx.staff.id);
  const due = rows.filter((r) => r.next_follow_up && r.next_follow_up <= today);
  const won = (closed ?? []).filter((c) => c.status === "won").length;
  const lost = (closed ?? []).filter((c) => c.status === "lost").length;

  return (
    <>
      <PageHeader
        eyebrow={`Enquiries · ${branch.name}`}
        title="Enquiry pipeline"
        actions={
          <span className="flex items-center gap-4">
            <Link href="/reports/library" className="text-sm font-semibold text-peacock hover:underline">
              Reports
            </Link>
            {can(ctx, "enquiries", "create") && (
              <Link href="/enquiries?tab=new" className={buttonClass("primary", "sm")}>
                New enquiry
              </Link>
            )}
          </span>
        }
      />
      <dl className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Open", value: rows.length },
          { label: "Follow-ups due", value: due.length, warn: due.length > 0 },
          { label: "Won this month", value: won },
          { label: "Conversion this month", value: won + lost ? `${Math.round((won / (won + lost)) * 100)}%` : "—" },
        ].map((s) => (
          <div key={s.label} className="rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3">
            <dt className="text-xs font-semibold uppercase tracking-wide text-text-muted">{s.label}</dt>
            <dd className={cn("mt-1 text-2xl font-semibold tabular-nums", s.warn && "text-status-no-show")}>{s.value}</dd>
          </div>
        ))}
      </dl>
      <nav className="mb-5 flex gap-1 overflow-x-auto border-b border-border" aria-label="Enquiries">
        {TABS.map((t) => (
          <Link key={t.key} href={`/enquiries?tab=${t.key}${mine && t.key !== "new" ? "&mine=1" : ""}`} className={cn("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold", current.key === t.key ? "border-primary text-text" : "border-transparent text-text-muted hover:text-text")}>
            {t.label}
            {t.key === "followups" && due.length > 0 && <span className="ml-1.5 rounded-full bg-status-no-show px-1.5 text-[11px] text-white">{due.length}</span>}
          </Link>
        ))}
        {current.key !== "new" && current.key !== "all" && (
          <Link href={`/enquiries?tab=${current.key}${mine ? "" : "&mine=1"}`} className="ml-auto self-center whitespace-nowrap px-3 text-xs font-semibold text-peacock hover:underline">
            {mine ? "Show everyone's" : "Only mine"}
          </Link>
        )}
      </nav>

      {current.key === "pipeline" && <Pipeline rows={rows} today={today} />}
      {current.key === "followups" && <List rows={due} today={today} empty="No follow-ups due today. Well done." />}
      {current.key === "all" && <AllTab branchId={branch.id} q={sp.q ?? ""} status={sp.status ?? ""} today={today} />}
      {current.key === "new" &&
        (can(ctx, "enquiries", "create") ? (
          <Card className="max-w-3xl">
            <CardHeader title="Record an enquiry" eyebrow="SOP 6.2 · understand the requirement, share approved information, plan the follow-up" />
            <div className="p-5">
              <EnquiryForm
                branchId={branch.id}
                me={ctx.staff.id}
                counsellors={(counsellors ?? []).map((c) => ({ id: c.id, name: c.full_name }))}
                services={(services ?? []).map((s) => ({ id: s.id, name: s.name }))}
              />
            </div>
          </Card>
        ) : (
          <EmptyState title="You can view enquiries but not record them" />
        ))}
    </>
  );
}

function EnquiryCard({ r, today }: { r: Row; today: string }) {
  const overdue = r.next_follow_up && r.next_follow_up < today;
  const isToday = r.next_follow_up === today;
  return (
    <Link href={`/enquiries/${r.id}`} className="block rounded-lg border border-border bg-surface p-3 text-sm shadow-sm hover:border-primary">
      <div className="flex items-start justify-between gap-2">
        <span className="font-semibold">{r.name}</span>
        {r.patient_id && <Badge tone="info">Patient</Badge>}
      </div>
      <p className="mt-0.5 line-clamp-2 text-text-muted">{r.interest}</p>
      <div className="mt-2 flex flex-wrap gap-x-2 text-xs text-text-muted">
        <span>{ENQUIRY_SOURCES[r.source as keyof typeof ENQUIRY_SOURCES] ?? r.source}</span>
        {r.counsellor && <span>· {r.counsellor.full_name}</span>}
        {r.next_follow_up && <span className={cn(overdue && "font-semibold text-status-no-show", isToday && "font-semibold text-text")}>· follow up {isToday ? "today" : formatDate(r.next_follow_up)}</span>}
      </div>
    </Link>
  );
}

function Pipeline({ rows, today }: { rows: Row[]; today: string }) {
  if (!rows.length) return <EmptyState title="No open enquiries">Record walk-ins, calls and messages so nobody is forgotten.</EmptyState>;
  return (
    <div className="grid gap-4 overflow-x-auto pb-2 md:grid-cols-5">
      {OPEN_STATUSES.map((s) => {
        const col = rows.filter((r) => r.status === s);
        return (
          <section key={s} className="min-w-56 rounded-[var(--radius-card)] bg-surface-sunken p-2">
            <h2 className="mb-2 flex items-center justify-between px-1 text-xs font-semibold uppercase tracking-wide text-text-muted">
              {statusLabel(s)} <span className="tabular-nums">{col.length}</span>
            </h2>
            <div className="flex flex-col gap-2">
              {col.map((r) => (
                <EnquiryCard key={r.id} r={r} today={today} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function List({ rows, today, empty }: { rows: Row[]; today: string; empty: string }) {
  return (
    <Card>
      <ul className="divide-y divide-border">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/enquiries/${r.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm hover:bg-surface-sunken">
              <Badge tone={ENQUIRY_STATUSES.find((s) => s.key === r.status)?.tone ?? "neutral"}>{statusLabel(r.status)}</Badge>
              <span className="font-semibold">{r.name}</span>
              <span className="text-text-muted">{formatPhone(r.phone)}</span>
              <span className="min-w-0 flex-1 truncate text-text-muted">{r.interest}</span>
              {r.next_follow_up && (
                <span className={cn("text-xs", r.next_follow_up < today ? "font-semibold text-status-no-show" : "text-text-muted")}>follow up {formatDate(r.next_follow_up)}</span>
              )}
              {r.lost_reason && <span className="text-xs text-text-muted">· {r.lost_reason}</span>}
              {r.counsellor && <span className="text-xs text-text-muted">· {r.counsellor.full_name}</span>}
            </Link>
          </li>
        ))}
        {!rows.length && <li className="px-5 py-6 text-sm text-text-muted">{empty}</li>}
      </ul>
    </Card>
  );
}

async function AllTab({ branchId, q, status, today }: { branchId: string; q: string; status: string; today: string }) {
  const supabase = await createClient();
  let query = supabase.from("enquiries").select(SELECT).eq("branch_id", branchId).order("created_at", { ascending: false }).limit(200);
  if (status) query = query.eq("status", status);
  const term = q.replace(/[^\p{L}\p{N} +]/gu, "").trim();
  if (term) query = query.or(`name.ilike.%${term}%,phone.ilike.%${term.replace(/\D/g, "") || term}%`);
  const { data } = await query;
  return (
    <>
      <form className="mb-4 flex flex-wrap gap-2" action="/enquiries">
        <input type="hidden" name="tab" value="all" />
        <Input name="q" defaultValue={q} placeholder="Name or phone" className="w-64" aria-label="Search" />
        <Select name="status" defaultValue={status} className="w-44" aria-label="Stage">
          <option value="">All stages</option>
          {ENQUIRY_STATUSES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </Select>
        <button type="submit" className={buttonClass("secondary", "sm", "h-10")}>
          Filter
        </button>
      </form>
      <List rows={(data ?? []) as unknown as Row[]} today={today} empty="No enquiries match." />
    </>
  );
}
