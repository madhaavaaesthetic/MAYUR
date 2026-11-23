import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { COMMISSION_SOURCES, PAYOUT_METHODS, PROFILE_STATUSES, type Tier } from "@/config/commissions";
import { can, requireStaff } from "@/lib/auth/staff";
import { achievements, monthBounds } from "@/lib/commissions";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { zonedToday } from "@/lib/time";
import { cn, formatDate } from "@/lib/utils";
import { NewProfile, PayoutForm, ProfileForm, ProfileStatusButtons, RecalcForm, TargetInput } from "./widgets";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Incentives" };

type Entry = {
  id: string;
  staff_id: string;
  description: string;
  source: string;
  base_paise: number;
  rate_applied: number;
  amount_paise: number;
  earned_on: string;
  status: string;
  reversal_of: string | null;
  invoice_item_id: string | null;
  commission_profiles: { name: string; calc: string } | null;
  invoice_items: { invoices: { balance_paise: number } | null } | null;
};
const ENTRY = "id, staff_id, description, source, base_paise, rate_applied, amount_paise, earned_on, status, reversal_of, invoice_item_id, commission_profiles(name, calc), invoice_items(invoices(balance_paise))";
const payable = (e: Entry) => e.status === "accrued" && (!e.invoice_item_id || !!e.reversal_of || (e.invoice_items?.invoices?.balance_paise ?? 1) <= 0);
const sum = (es: Entry[]) => es.reduce((s, e) => s + e.amount_paise, 0);

/** PRD §6.11: incentive profiles, accrued ledger, payouts, target vs achievement. Everyone sees their own. */
export default async function CommissionsPage({ searchParams }: { searchParams: Promise<{ tab?: string; m?: string }> }) {
  const ctx = await requireStaff();
  const sp = await searchParams;
  const today = zonedToday("Asia/Kolkata");
  const month = sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : today.slice(0, 7);
  const { from, to } = monthBounds(month);
  const team = can(ctx, "commissions", "view");
  const edit = can(ctx, "commissions", "edit");
  const tabs = [
    { key: "mine", label: "My incentives" },
    ...(team ? [{ key: "team", label: "Team & payouts" }, { key: "targets", label: "Targets" }] : []),
    ...(team || edit ? [{ key: "profiles", label: "Incentive rules" }] : []),
  ];
  const current = tabs.find((t) => t.key === sp.tab) ?? tabs[0]!;
  const prev = (() => {
    const [y, m] = month.split("-").map(Number);
    return m === 1 ? `${y! - 1}-12` : `${y}-${String(m! - 1).padStart(2, "0")}`;
  })();
  const next = (() => {
    const [y, m] = month.split("-").map(Number);
    return m === 12 ? `${y! + 1}-01` : `${y}-${String(m! + 1).padStart(2, "0")}`;
  })();
  const monthLabel = new Date(`${month}-01T12:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const shortMonth = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString("en-IN", { month: "short", year: "numeric" });

  return (
    <>
      <PageHeader
        eyebrow="Incentives"
        title={`Incentives · ${monthLabel}`}
        actions={
          <span className="flex items-center gap-2">
            <Link href={`/commissions?tab=${current.key}&m=${prev}`} className={buttonClass("secondary", "sm")}>
              ← {shortMonth(prev)}
            </Link>
            {next <= today.slice(0, 7) && (
              <Link href={`/commissions?tab=${current.key}&m=${next}`} className={buttonClass("secondary", "sm")}>
                {shortMonth(next)} →
              </Link>
            )}
          </span>
        }
      />
      {tabs.length > 1 && (
        <nav className="mb-5 flex flex-wrap gap-x-1 border-b border-border" aria-label="Incentives">
          {tabs.map((t) => (
            <Link key={t.key} href={`/commissions?tab=${t.key}&m=${month}`} className={cn("whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold", current.key === t.key ? "border-primary text-text" : "border-transparent text-text-muted hover:text-text")}>
              {t.label}
            </Link>
          ))}
        </nav>
      )}
      {current.key === "mine" && <MineTab staffId={ctx.staff.id} month={month} from={from} to={to} branchIds={ctx.branches.map((b) => b.id)} />}
      {current.key === "team" && <TeamTab from={from} to={to} today={today} canPay={can(ctx, "commissions", "approve")} branchIds={ctx.activeBranch ? [ctx.activeBranch.id] : ctx.branches.map((b) => b.id)} />}
      {current.key === "targets" && <TargetsTab month={month} canEdit={edit} branchIds={ctx.activeBranch ? [ctx.activeBranch.id] : ctx.branches.map((b) => b.id)} />}
      {current.key === "profiles" && <ProfilesTab canEdit={edit} from={from} to={to} branches={ctx.branches.map((b) => ({ id: b.id, name: b.name }))} />}
    </>
  );
}

function EntryTable({ rows, showStaff }: { rows: (Entry & { staffName?: string })[]; showStaff?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-text-muted">
          <tr>
            <th className="px-5 py-2">Date</th>
            {showStaff && <th className="py-2 pr-3">Staff</th>}
            <th className="py-2 pr-3">For</th>
            <th className="py-2 pr-3">Rule</th>
            <th className="py-2 pr-3 text-right">On</th>
            <th className="py-2 pr-3 text-right">Earned</th>
            <th className="py-2 pr-5">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((e) => (
            <tr key={e.id} className={e.status === "reversed" ? "text-text-muted line-through" : ""}>
              <td className="px-5 py-2 tabular-nums">{formatDate(e.earned_on)}</td>
              {showStaff && <td className="py-2 pr-3">{e.staffName}</td>}
              <td className="max-w-72 truncate py-2 pr-3">{e.description}</td>
              <td className="py-2 pr-3 text-text-muted">
                {e.commission_profiles?.name} · {e.commission_profiles?.calc === "fixed" ? formatINR(Number(e.rate_applied)) : `${e.rate_applied}%`}
              </td>
              <td className="py-2 pr-3 text-right tabular-nums">{formatINR(e.base_paise)}</td>
              <td className={cn("py-2 pr-3 text-right font-semibold tabular-nums", e.amount_paise < 0 && "text-destructive")}>{formatINR(e.amount_paise)}</td>
              <td className="py-2 pr-5">
                <Badge tone={e.status === "paid" ? "success" : e.status === "reversed" ? "neutral" : payable(e) ? "info" : "warning"}>
                  {e.status === "accrued" ? (payable(e) ? "Payable" : "Awaiting payment") : e.status}
                </Badge>
              </td>
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td colSpan={7} className="px-5 py-4 text-text-muted">
                Nothing earned in this month.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-border bg-surface px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-text-muted">{hint}</p>}
    </div>
  );
}

async function MineTab({ staffId, month, from, to, branchIds }: { staffId: string; month: string; from: string; to: string; branchIds: string[] }) {
  const supabase = await createClient();
  const [{ data: entries }, { data: payouts }, { data: targets }, ach] = await Promise.all([
    supabase.from("commission_entries").select(ENTRY).eq("staff_id", staffId).gte("earned_on", from).lte("earned_on", to).order("earned_on", { ascending: false }).limit(500),
    supabase.from("commission_payouts").select("id, period_to, amount_paise, entries, method, reference, paid_at").eq("staff_id", staffId).order("paid_at", { ascending: false }).limit(12),
    supabase.from("staff_targets").select("metric, target_paise").eq("staff_id", staffId).eq("month", from),
    achievements(month, branchIds),
  ]);
  const rows = (entries ?? []) as unknown as Entry[];
  const live = rows.filter((e) => e.status !== "reversed");
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Earned this month" value={formatINR(sum(live))} />
        <Stat label="Payable" value={formatINR(sum(live.filter(payable)))} hint="Sales count once the invoice is fully paid" />
        <Stat label="Already paid" value={formatINR(sum(live.filter((e) => e.status === "paid")))} />
        {(targets ?? []).map((t) => {
          const a = (t.metric === "sales" ? ach.sales : ach.performed).get(staffId) ?? 0;
          return <Stat key={t.metric} label={`Target · ${t.metric}`} value={`${t.target_paise ? Math.round((a / t.target_paise) * 100) : 0}%`} hint={`${formatINR(a)} of ${formatINR(t.target_paise)}`} />;
        })}
      </div>
      <Card>
        <CardHeader title="What I earned" />
        <EntryTable rows={rows} />
      </Card>
      <Card>
        <CardHeader title="Payouts" />
        <ul className="divide-y divide-border text-sm">
          {(payouts ?? []).map((p) => (
            <li key={p.id} className="flex flex-wrap justify-between gap-3 px-5 py-2.5">
              <span>
                {formatDate(p.paid_at)} · up to {formatDate(p.period_to)} · {p.entries} entries
              </span>
              <span className="font-semibold tabular-nums">
                {formatINR(p.amount_paise)} <span className="font-normal text-text-muted">· {PAYOUT_METHODS[p.method as keyof typeof PAYOUT_METHODS]}{p.reference ? ` · ${p.reference}` : ""}</span>
              </span>
            </li>
          ))}
          {!payouts?.length && <li className="px-5 py-3 text-text-muted">No payouts yet.</li>}
        </ul>
      </Card>
    </div>
  );
}

async function TeamTab({ from, to, today, canPay, branchIds }: { from: string; to: string; today: string; canPay: boolean; branchIds: string[] }) {
  const supabase = await createClient();
  const [{ data: month }, { data: open }, { data: staff }] = await Promise.all([
    supabase.from("commission_entries").select(ENTRY).in("branch_id", branchIds).gte("earned_on", from).lte("earned_on", to).order("earned_on", { ascending: false }).limit(3000),
    supabase.from("commission_entries").select(ENTRY).in("branch_id", branchIds).eq("status", "accrued").lte("earned_on", today).limit(5000),
    supabase.from("staff_profiles").select("id, full_name, role_key").order("full_name"),
  ]);
  const name = new Map((staff ?? []).map((s) => [s.id, s.full_name]));
  const rows = ((month ?? []) as unknown as Entry[]).map((e) => ({ ...e, staffName: name.get(e.staff_id) ?? "—" }));
  const openRows = (open ?? []) as unknown as Entry[];
  const people = [...new Set([...rows.map((e) => e.staff_id), ...openRows.map((e) => e.staff_id)])].sort((a, b) => (name.get(a) ?? "").localeCompare(name.get(b) ?? ""));
  if (!people.length)
    return (
      <EmptyState title="No incentives yet">
        Create and activate an incentive rule; entries appear automatically as invoices are raised and sessions are done.
      </EmptyState>
    );
  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader title="By person" eyebrow="Payable = earned to date, with sales on fully paid invoices" />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-text-muted">
              <tr>
                <th className="px-5 py-2">Staff</th>
                <th className="py-2 pr-3 text-right">Earned this month</th>
                <th className="py-2 pr-3 text-right">Paid this month</th>
                <th className="py-2 pr-3 text-right">Awaiting invoice payment</th>
                <th className="py-2 pr-3 text-right">Payable now</th>
                <th className="py-2 pr-5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {people.map((id) => {
                const mine = rows.filter((e) => e.staff_id === id && e.status !== "reversed");
                const o = openRows.filter((e) => e.staff_id === id);
                const pay = sum(o.filter(payable));
                return (
                  <tr key={id}>
                    <td className="px-5 py-2 font-semibold">{name.get(id)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatINR(sum(mine))}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{formatINR(sum(mine.filter((e) => e.status === "paid")))}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-text-muted">{formatINR(sum(o.filter((e) => !payable(e))))}</td>
                    <td className="py-2 pr-3 text-right font-semibold tabular-nums">{formatINR(pay)}</td>
                    <td className="py-2 pr-5">{canPay && <PayoutForm staffId={id} payablePaise={pay} defaultTo={today} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <Card>
        <CardHeader title="Entries this month" />
        <EntryTable rows={rows} showStaff />
      </Card>
    </div>
  );
}

async function TargetsTab({ month, canEdit, branchIds }: { month: string; canEdit: boolean; branchIds: string[] }) {
  const supabase = await createClient();
  const [{ data: staff }, { data: targets }, ach] = await Promise.all([
    supabase.from("staff_profiles").select("id, full_name, role_key, home_branch_id, roles(label)").eq("is_active", true).in("home_branch_id", branchIds).order("full_name"),
    supabase.from("staff_targets").select("staff_id, metric, target_paise").eq("month", `${month}-01`),
    achievements(month, branchIds),
  ]);
  const target = (id: string, m: string) => (targets ?? []).find((t) => t.staff_id === id && t.metric === m)?.target_paise ?? null;
  const cell = (id: string, metric: "sales" | "performed") => {
    const t = target(id, metric);
    const a = (metric === "sales" ? ach.sales : ach.performed).get(id) ?? 0;
    const pct = t ? Math.round((a / t) * 100) : null;
    return (
      <td className="py-2 pr-3 align-top">
        <div className="tabular-nums">
          {formatINR(a)}
          {t ? <span className="text-xs text-text-muted"> of {formatINR(t)}</span> : null}
          {pct != null && <span className={cn("ml-2 text-xs font-semibold", pct >= 100 ? "text-status-completed" : pct >= 70 ? "text-text" : "text-status-no-show")}>{pct}%</span>}
        </div>
        {pct != null && (
          <div className="mt-1 h-1.5 w-40 rounded-full bg-surface-sunken">
            <div className={cn("h-1.5 rounded-full", pct >= 100 ? "bg-status-completed" : "bg-primary")} style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
        )}
        {canEdit ? <div className="mt-1"><TargetInput staffId={id} month={month} metric={metric} initialPaise={t} /></div> : t != null && <p className="text-xs text-text-muted">of {formatINR(t)}</p>}
      </td>
    );
  };
  return (
    <Card>
      <CardHeader title="Target vs achievement" eyebrow="Sales = lines where they are the salesperson · Performed = lines they performed + package sessions they did" />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-text-muted">
            <tr>
              <th className="px-5 py-2">Staff</th>
              <th className="py-2 pr-3">Sales</th>
              <th className="py-2 pr-3">Performed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {(staff ?? [])
              .filter((s) => s.role_key !== "super_admin")
              .map((s) => (
                <tr key={s.id}>
                  <td className="px-5 py-2 align-top font-semibold">
                    {s.full_name}
                    <span className="block text-xs font-normal text-text-muted">{(s.roles as { label: string } | null)?.label ?? s.role_key}</span>
                  </td>
                  {cell(s.id, "sales")}
                  {cell(s.id, "performed")}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

async function ProfilesTab({ canEdit, from, to, branches }: { canEdit: boolean; from: string; to: string; branches: { id: string; name: string }[] }) {
  const supabase = await createClient();
  const [{ data: profiles }, { data: services }, { data: packages }, { data: products }, { data: roles }, { data: staff }, { data: toggle }] = await Promise.all([
    supabase.from("commission_profiles").select("*").order("status").order("name"),
    supabase.from("services").select("id, name").eq("is_active", true).order("name"),
    supabase.from("packages").select("id, name").eq("is_active", true).order("name"),
    supabase.from("products").select("id, name").eq("is_active", true).order("name"),
    supabase.from("roles").select("key, label").order("sort"),
    supabase.from("staff_profiles").select("id, full_name").eq("is_active", true).order("full_name"),
    supabase.from("settings").select("value").is("branch_id", null).eq("key", "commissions.enabled").maybeSingle(),
  ]);
  const opts = {
    branches,
    items: { service: (services ?? []).map((s) => ({ id: s.id, name: s.name })), package: (packages ?? []).map((s) => ({ id: s.id, name: s.name })), product: (products ?? []).map((s) => ({ id: s.id, name: s.name })) },
    roles: (roles ?? []).map((r) => ({ id: r.key, name: r.label })),
    staff: (staff ?? []).map((s) => ({ id: s.id, name: s.full_name })),
  };
  const all = [...opts.items.service, ...opts.items.package, ...opts.items.product, ...branches, ...opts.roles, ...opts.staff];
  const names = (ids: string[], empty: string) => (ids.length ? ids.map((i) => all.find((o) => o.id === i)?.name ?? "—").join(", ") : empty);
  const enabled = toggle?.value !== false;
  return (
    <div className="flex flex-col gap-5">
      {!enabled && <p className="rounded-[var(--radius-card)] border border-status-no-show/40 bg-status-no-show-tint px-4 py-3 text-sm text-status-no-show">Incentive Control is off in Settings: no new entries are being created.</p>}
      {canEdit && (
        <Card>
          <CardHeader title="Add a rule" eyebrow="Who earns: salesperson (sales) or the person who did the work (performance)" />
          <div className="p-5">
            <NewProfile {...opts} />
          </div>
        </Card>
      )}
      {(profiles ?? []).map((p) => {
        const st = PROFILE_STATUSES[p.status as keyof typeof PROFILE_STATUSES];
        const tiers = (p.tiers ?? []) as unknown as Tier[];
        const rate = (r: number) => (p.calc === "fixed" ? formatINR(r) : `${r}%`);
        return (
          <Card key={p.id}>
            <CardHeader title={p.name} eyebrow={COMMISSION_SOURCES[p.source as keyof typeof COMMISSION_SOURCES]?.label} actions={<Badge tone={st?.tone ?? "neutral"}>{st?.label ?? p.status}</Badge>} />
            <div className="flex flex-col gap-3 p-5 text-sm">
              <p>
                <span className="font-semibold">{rate(Number(p.rate))}</span>
                {p.calc === "percent" ? ` of the ${p.base} amount` : p.source === "package_performance" ? " per session" : " per unit"}
                {tiers.length > 0 && ` · tiers: ${tiers.map((t) => `from ${formatINR(t.from_paise)} → ${rate(t.rate)}`).join(", ")}`}
                {` · from ${formatDate(p.effective_from)}${p.effective_to ? ` to ${formatDate(p.effective_to)}` : ""}`}
              </p>
              <p className="text-text-muted">
                {names(p.branch_ids, "All branches")} · {names(p.ref_ids, "all items")} · {names(p.role_keys, "all roles")}
                {p.staff_ids.length ? ` · only ${names(p.staff_ids, "")}` : ""}
              </p>
              {p.notes && <p className="text-text-muted">{p.notes}</p>}
              {canEdit && (
                <>
                  <ProfileStatusButtons id={p.id} status={p.status} />
                  {p.status !== "archived" && (
                    <details>
                      <summary className="cursor-pointer text-sm font-semibold text-peacock">Edit rule</summary>
                      <div className="mt-3">
                        <ProfileForm
                          {...opts}
                          id={p.id}
                          initial={{
                            name: p.name,
                            source: p.source as keyof typeof COMMISSION_SOURCES,
                            calc: p.calc as "percent" | "fixed",
                            base: p.base as "gross" | "net",
                            rate: Number(p.rate),
                            tiers,
                            effectiveFrom: p.effective_from,
                            effectiveTo: p.effective_to,
                            branchIds: p.branch_ids,
                            refIds: p.ref_ids,
                            roleKeys: p.role_keys,
                            staffIds: p.staff_ids,
                            notes: p.notes ?? "",
                          }}
                        />
                      </div>
                    </details>
                  )}
                </>
              )}
            </div>
          </Card>
        );
      })}
      {!profiles?.length && !canEdit && <EmptyState title="No incentive rules yet" />}
      {canEdit && (
        <Card>
          <CardHeader title="Apply rules to past invoices" eyebrow="Use after adding or activating a rule; existing entries are kept, nothing is counted twice" />
          <div className="p-5">
            <RecalcForm defaultFrom={from} defaultTo={to} />
          </div>
        </Card>
      )}
    </div>
  );
}
