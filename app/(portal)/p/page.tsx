import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { CalendarDays, FileText, LogOut, ReceiptIndianRupee } from "lucide-react";
import { LiveRefresh } from "@/components/layout/live-refresh";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { isPatientClaims } from "@/lib/auth/portal";
import { razorpayConfigured } from "@/lib/integrations/razorpay";
import { formatINR } from "@/lib/money";
import { PayBillButton } from "./pay-button";
import { packageProgress, type SessionStatus } from "@/lib/packages";
import { createClient } from "@/lib/supabase/server";
import { formatPhone } from "@/lib/utils";
import { portalSignOut } from "./actions";

export const metadata: Metadata = { title: "My record" };
export const dynamic = "force-dynamic";

type Visit = {
  id: string;
  ref: string | null;
  starts_at: string;
  ends_at: string;
  status: string;
  type: string;
  branch: string;
  timezone: string | null;
  doctor: string | null;
  services: string[];
};
type MyRecord = {
  patient: {
    code: string;
    full_name: string;
    phone: string | null;
    email: string | null;
    date_of_birth: string | null;
    registered_branch: string;
    business: string;
  };
  appointments: Visit[];
  invoices: {
    id: string;
    number: string;
    date: string;
    status: "unpaid" | "partial" | "paid";
    branch: string;
    total_paise: number;
    paid_paise: number;
    credited_paise: number;
    balance_paise: number;
    items: string[];
  }[];
  wallet_paise: number;
};

const BILL: Record<string, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  paid: { label: "Paid", tone: "success" },
  partial: { label: "Part paid", tone: "warning" },
  unpaid: { label: "Due", tone: "danger" },
};

const STATUS: Record<string, { label: string; tone: "neutral" | "info" | "success" | "warning" | "danger" }> = {
  scheduled: { label: "Booked", tone: "warning" },
  confirmed: { label: "Confirmed", tone: "info" },
  checked_in: { label: "At the clinic", tone: "info" },
  engaged: { label: "In treatment", tone: "info" },
  completed: { label: "Completed", tone: "success" },
  no_show: { label: "Missed", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};
const TYPE: Record<string, string> = { consultation: "Consultation", follow_up: "Follow-up", counselling: "Counselling", procedure: "Procedure" };
const ACTIVE = new Set(["scheduled", "confirmed", "checked_in", "engaged"]);

function when(v: Visit) {
  const tz = v.timezone ?? "Asia/Kolkata";
  const day = new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date(v.starts_at));
  const time = new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date(v.starts_at));
  return { day, time: time.toLowerCase() };
}

function VisitRow({ v }: { v: Visit }) {
  const { day, time } = when(v);
  const status = STATUS[v.status] ?? { label: v.status, tone: "neutral" as const };
  const what = v.services.length ? v.services.join(", ") : TYPE[v.type] ?? v.type;
  return (
    <li className="flex items-start justify-between gap-3 px-5 py-4">
      <div className="min-w-0">
        <p className="font-semibold text-text">
          {day} <span className="font-normal text-text-muted">· {time}</span>
        </p>
        <p className="mt-0.5 truncate text-sm text-text">{what}</p>
        <p className="mt-0.5 text-xs text-text-muted">
          {v.branch}
          {v.doctor ? ` · ${v.doctor}` : ""}
          {v.ref ? <span className="ml-1 font-mono tabular-nums"> · {v.ref}</span> : null}
        </p>
      </div>
      <Badge tone={status.tone} className="shrink-0">
        {status.label}
      </Badge>
    </li>
  );
}

function Empty({ icon: Icon, children }: { icon: typeof FileText; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 px-5 py-6 text-sm text-text-muted">
      <Icon className="size-5 shrink-0 text-text-muted" aria-hidden />
      <p>{children}</p>
    </div>
  );
}

export default async function MyRecordPage({ searchParams }: { searchParams: Promise<{ paid?: string }> }) {
  const { paid } = await searchParams;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims || !isPatientClaims(claims.claims)) redirect("/p/login");

  const { data } = await supabase.rpc("portal_my_record");
  const record = data as MyRecord | null;
  if (!record?.patient) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-shell px-4">
        <Card className="max-w-sm p-6 text-center">
          <p className="text-text">This record isn&apos;t available any more. Please contact the clinic.</p>
          <form action={portalSignOut} className="mt-4">
            <button className="text-sm font-semibold text-peacock hover:underline">Sign out</button>
          </form>
        </Card>
      </main>
    );
  }

  const { patient, appointments } = record;
  // RLS: a signed-in patient reads only their own packages.
  const { data: myPackages } = await supabase
    .from("package_instances")
    .select("id, name, status, valid_till, package_instance_sessions(seq, name, planned_date, status)")
    .order("created_at", { ascending: false });
  const { data: myRx } = await supabase.from("prescriptions").select("id, created_at, items").order("created_at", { ascending: false }).limit(30);
  const now = Date.now();
  const upcoming = appointments.filter((a) => ACTIVE.has(a.status) && new Date(a.ends_at).getTime() >= now).reverse();
  const past = appointments.filter((a) => !upcoming.includes(a));

  return (
    <div className="min-h-screen bg-shell">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <Image src="/logo.png" alt="MAYUR" width={1812} height={868} priority className="h-auto w-28" />
          <div className="flex items-center gap-4">
            <LiveRefresh branchId={null} />
            <form action={portalSignOut}>
              <button className="inline-flex items-center gap-1.5 text-sm font-semibold text-text-muted hover:text-text">
                <LogOut className="size-4" aria-hidden /> Sign out
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto flex max-w-2xl flex-col gap-5 px-4 py-6">
        {paid &&
          (() => {
            const bill = record.invoices.find((b) => b.id === paid);
            const settled = bill && bill.balance_paise <= 0;
            return (
              <div
                role="status"
                className={`rounded-[var(--radius-control)] px-4 py-3 text-sm ${settled ? "bg-status-completed-tint text-status-completed" : "bg-[#E3EEF9] text-peacock-deep"}`}
              >
                {settled
                  ? `Payment received for bill ${bill.number}. Thank you!`
                  : "Thank you! We're confirming your payment with the bank. This page updates by itself in a few seconds."}
              </div>
            );
          })()}
        <section className="bg-peacock-gradient rounded-[var(--radius-card)] p-5 text-white">
          <p className="text-xs font-semibold uppercase tracking-wider text-white/80">{patient.business}</p>
          <h1 className="mt-1 font-display text-3xl leading-tight">{patient.full_name}</h1>
          <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-white/90">
            <div>
              <dt className="sr-only">Patient ID</dt>
              <dd className="font-mono tabular-nums">{patient.code}</dd>
            </div>
            {patient.phone && (
              <div>
                <dt className="sr-only">Mobile</dt>
                <dd className="tabular-nums">{formatPhone(patient.phone)}</dd>
              </div>
            )}
            <div>
              <dt className="sr-only">Registered at</dt>
              <dd>Registered at {patient.registered_branch}</dd>
            </div>
          </dl>
        </section>

        <Card>
          <CardHeader eyebrow="Appointments" title="Upcoming visits" />
          {upcoming.length ? (
            <ul className="divide-y divide-border">{upcoming.map((v) => <VisitRow key={v.id} v={v} />)}</ul>
          ) : (
            <Empty icon={CalendarDays}>No upcoming visits. To book, call the clinic or use the Madhaav website.</Empty>
          )}
        </Card>

        <Card>
          <CardHeader eyebrow="History" title="Past visits & procedures" />
          {past.length ? (
            <ul className="divide-y divide-border">{past.map((v) => <VisitRow key={v.id} v={v} />)}</ul>
          ) : (
            <Empty icon={CalendarDays}>Your past visits will be listed here.</Empty>
          )}
        </Card>

        {(myPackages ?? []).length > 0 && (
          <Card>
            <CardHeader eyebrow="Treatments" title="My packages" />
            <ul className="divide-y divide-border">
              {(myPackages ?? []).map((pk) => {
                const sessions = (pk.package_instance_sessions ?? []) as { seq: number; name: string; planned_date: string | null; status: SessionStatus }[];
                const prog = packageProgress(sessions);
                const next = [...sessions].sort((a, b) => a.seq - b.seq).find((s) => s.status !== "completed" && s.status !== "cancelled");
                return (
                  <li key={pk.id} className="px-5 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-semibold text-text">{pk.name}</p>
                      <Badge tone={pk.status === "completed" ? "success" : pk.status === "active" ? "info" : "neutral"} className="shrink-0">
                        {pk.status === "active" ? `${prog.done}/${prog.total} done` : pk.status}
                      </Badge>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-sunken" role="progressbar" aria-valuenow={prog.percent} aria-valuemin={0} aria-valuemax={100}>
                      <div className="h-full rounded-full bg-status-completed" style={{ width: `${prog.percent}%` }} />
                    </div>
                    {next && pk.status === "active" && (
                      <p className="mt-2 text-xs text-text-muted">
                        Next: {next.name}
                        {next.planned_date
                          ? ` · around ${new Date(`${next.planned_date}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}`
                          : ""}
                        {next.status === "scheduled" ? " (booked)" : ""}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}

        <Card>
          <CardHeader
            eyebrow="Billing"
            title="Bills & payments"
            actions={record.wallet_paise > 0 ? <Badge tone="info">Wallet {formatINR(record.wallet_paise)}</Badge> : undefined}
          />
          {record.invoices.length ? (
            <ul className="divide-y divide-border">
              {record.invoices.map((b) => {
                const credited = b.credited_paise >= b.total_paise && b.credited_paise > 0;
                const st = credited ? { label: "Credited", tone: "neutral" as const } : BILL[b.status] ?? { label: b.status, tone: "neutral" as const };
                return (
                  <li key={b.id} className="flex items-start justify-between gap-3 px-5 py-4">
                    <div className="min-w-0">
                      <p className="font-semibold text-text">
                        {formatINR(b.total_paise)} <span className="font-normal text-text-muted">· {new Date(`${b.date}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</span>
                      </p>
                      <p className="mt-0.5 truncate text-sm text-text">{b.items.join(", ")}</p>
                      <p className="mt-0.5 text-xs text-text-muted">
                        {b.branch} · <span className="font-mono">{b.number}</span>
                        {b.balance_paise > 0 && <span className="font-semibold text-destructive"> · {formatINR(b.balance_paise)} due</span>}
                      </p>
                      {b.balance_paise >= 100 && <PayBillButton invoiceId={b.id} amountPaise={b.balance_paise} enabled={razorpayConfigured()} />}
                    </div>
                    <Badge tone={st.tone} className="shrink-0">
                      {st.label}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty icon={ReceiptIndianRupee}>No bills yet. Invoices and receipts from the clinic will appear here.</Empty>
          )}
        </Card>

        <Card>
          <CardHeader eyebrow="Documents" title="Reports & prescriptions" />
          {(myRx ?? []).length ? (
            <ul className="divide-y divide-border">
              {(myRx ?? []).map((r) => {
                const items = r.items as { drug: string }[];
                return (
                  <li key={r.id}>
                    <a href={`/p/rx/${r.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-shell">
                      <span className="min-w-0">
                        <span className="block font-semibold text-text">Prescription · {new Date(r.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
                        <span className="block truncate text-xs text-text-muted">{items.map((i) => i.drug).join(", ")}</span>
                      </span>
                      <span className="shrink-0 text-xs font-semibold text-peacock">View / print</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty icon={FileText}>No prescriptions yet. Prescriptions your doctor shares will appear here.</Empty>
          )}
        </Card>

        <p className="pb-4 text-center text-xs text-text-muted">
          Something looks wrong? Please tell the reception at {patient.registered_branch}; they can update your record.
        </p>
      </main>
    </div>
  );
}
