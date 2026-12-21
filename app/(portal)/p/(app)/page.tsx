import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { CalendarCheck, CalendarPlus, ChartNoAxesGantt, FileSignature, FileText, HeartPulse, ReceiptIndianRupee, ShoppingBag, Star } from "lucide-react";
import { pendingConsents } from "@/lib/portal-consents";
import { LiveRefresh } from "@/components/layout/live-refresh";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { RateVisit } from "@/components/portal/widgets";
import { formatINR } from "@/lib/money";
import { packageProgress, type SessionStatus } from "@/lib/packages";
import { fmtWhen, portalSettings, requirePatient } from "@/lib/portal";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatPhone } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "My clinic" };
const dd = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

export type MyRecord = {
  patient: { code: string; full_name: string; phone: string | null; email: string | null; date_of_birth: string | null; registered_branch: string; business: string };
  appointments: { id: string; ref: string | null; starts_at: string; ends_at: string; status: string; type: string; branch: string; timezone: string | null; doctor: string | null; services: string[] }[];
  invoices: { id: string; number: string; date: string; status: "unpaid" | "partial" | "paid"; branch: string; total_paise: number; paid_paise: number; credited_paise: number; balance_paise: number; items: string[] }[];
  wallet_paise: number;
};
const ACTIVE = new Set(["scheduled", "confirmed", "checked_in", "engaged"]);

/** Portal home: what's next, what's due, a visit to rate, latest updates. */
export default async function PortalHome({ searchParams }: { searchParams: Promise<{ paid?: string; welcome?: string }> }) {
  const { paid, welcome } = await searchParams;
  const me = await requirePatient();
  const [{ data }, { data: packages }, { data: notes }, settings] = await Promise.all([
    me.supabase.rpc("portal_my_record"),
    me.supabase.from("package_instances").select("id, name, status, package_instance_sessions(seq, name, planned_date, status)").eq("status", "active"),
    me.supabase.from("patient_notifications").select("id, title, body, link, created_at, read_at").eq("patient_id", me.patientId).order("created_at", { ascending: false }).limit(4),
    portalSettings(me.patient.business_id),
  ]);
  const record = data as MyRecord | null;
  if (!record?.patient) return <Card className="p-6 text-sm">This record isn&apos;t available any more. Please contact the clinic.</Card>;
  const { patient, appointments, invoices } = record;
  const now = Date.now();
  const next = appointments.filter((a) => ACTIVE.has(a.status) && new Date(a.ends_at).getTime() >= now).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  const due = invoices.reduce((s, i) => s + Math.max(0, i.balance_paise), 0);
  const lastDone = appointments.filter((a) => a.status === "completed").sort((a, b) => b.starts_at.localeCompare(a.starts_at))[0];
  const rated = lastDone ? (await createAdminClient().from("patient_feedback").select("id").eq("appointment_id", lastDone.id).maybeSingle()).data : null;
  const askRating = lastDone && !rated && now - new Date(lastDone.starts_at).getTime() < 14 * 86400000;
  const paidBill = paid ? invoices.find((b) => b.id === paid) : null;
  const w = next ? fmtWhen(next.starts_at, next.timezone ?? undefined) : null;
  // EMI instalment due in the next 7 days (or already overdue) for the active profile.
  const today = new Date(now).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const weekOut = new Date(now + 7 * 86400000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const { data: emiDue } = await createAdminClient()
    .from("emi_installments")
    .select("id, seq, due_date, amount_paise, emi_plans!inner(provider, reference_no, tenure_months, status, patient_id)")
    .eq("emi_plans.patient_id", me.patientId)
    .eq("emi_plans.status", "active")
    .in("status", ["due", "missed"])
    .lte("due_date", weekOut)
    .order("due_date")
    .limit(1)
    .maybeSingle();
  const emiPlan = emiDue?.emi_plans as { provider: string; reference_no: string; tenure_months: number } | null | undefined;
  const [{ data: health }, consents] = await Promise.all([
    createAdminClient().from("patients").select("medical_history_declared_at").eq("id", me.patientId).single(),
    pendingConsents(me.patientId, me.patient.business_id),
  ]);
  const toSign = consents.filter((c) => !c.optional).length;

  // Review date the doctor (or the treatment record) set: the soonest one from today on.
  const [{ data: cReview }, { data: tReview }] = await Promise.all([
    createAdminClient().from("consultations").select("follow_up_date").eq("patient_id", me.patientId).gte("follow_up_date", today).order("follow_up_date").limit(1).maybeSingle(),
    createAdminClient().from("treatment_records").select("follow_up_date, procedure_name").eq("patient_id", me.patientId).gte("follow_up_date", today).order("follow_up_date").limit(1).maybeSingle(),
  ]);
  const review = [
    cReview?.follow_up_date ? { date: cReview.follow_up_date, why: "Review with your doctor" } : null,
    tReview?.follow_up_date ? { date: tReview.follow_up_date, why: `Review after ${tReview.procedure_name ?? "your treatment"}` } : null,
  ]
    .filter((r): r is { date: string; why: string } => !!r)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  // Already booked from three days before the review date: show the booking instead of asking again.
  const reviewBooked = review
    ? appointments.some((a) => ACTIVE.has(a.status) && new Date(a.starts_at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) >= new Date(new Date(`${review.date}T00:00:00Z`).getTime() - 3 * 86400000).toISOString().slice(0, 10))
    : false;

  return (
    <>
      <LiveRefresh branchId={null} />
      {paid && (
        <div role="status" className={`rounded-[var(--radius-control)] px-4 py-3 text-sm ${paidBill && paidBill.balance_paise <= 0 ? "bg-status-completed-tint text-status-completed" : "bg-primary-tint text-peacock-deep"}`}>
          {paidBill && paidBill.balance_paise <= 0 ? `Payment received for bill ${paidBill.number}. Thank you!` : "Thank you! We're confirming your payment with the bank. This page updates by itself."}
        </div>
      )}
      {welcome === "back" && (
        <div role="status" className="rounded-[var(--radius-control)] bg-primary-tint px-4 py-3 text-sm">
          You already have an account with us, so we signed you in. Welcome back!
        </div>
      )}
      <section className="bg-peacock-gradient rounded-[var(--radius-card)] p-5 text-white">
        <p className="text-xs font-semibold uppercase tracking-wider text-white/80">{patient.business}</p>
        <h1 className="mt-1 font-display text-3xl leading-tight">{patient.full_name}</h1>
        <p className="mt-2 flex flex-wrap gap-x-5 text-sm text-white/90">
          <span className="font-mono tabular-nums">{patient.code}</span>
          {patient.phone && <span className="tabular-nums">{formatPhone(patient.phone)}</span>}
          <span>{patient.registered_branch}</span>
        </p>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { href: "/p/book", label: "Book a visit", icon: CalendarPlus },
          { href: "/p/bills", label: due > 0 ? `Pay ${formatINR(due)}` : "Bills", icon: ReceiptIndianRupee },
          { href: "/p/treatments", label: "Treatments & Rx", icon: FileText },
          { href: "/p/journey", label: "Treatment chart", icon: ChartNoAxesGantt },
          ...(settings.shopEnabled ? [{ href: "/p/shop", label: "Shop", icon: ShoppingBag }] : []),
        ].map((q) => (
          <Link key={q.href} href={q.href} className="flex flex-col items-center gap-2 rounded-[var(--radius-card)] border border-border bg-surface p-4 text-center text-sm font-semibold text-text hover:border-primary">
            <q.icon className="size-6 text-primary" aria-hidden />
            {q.label}
          </Link>
        ))}
      </div>

      {(!health?.medical_history_declared_at || toSign > 0) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {!health?.medical_history_declared_at && (
            <Link href="/p/me/health" className="flex items-start gap-3 rounded-[var(--radius-card)] border border-primary/30 bg-primary-tint px-4 py-3 text-sm hover:border-primary">
              <HeartPulse className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <span>
                <span className="block font-semibold">Add your health details</span>
                <span className="text-text-muted">Conditions, allergies and medicines, so the doctor can treat you safely.</span>
              </span>
            </Link>
          )}
          {toSign > 0 && (
            <Link href="/p/consents" className="flex items-start gap-3 rounded-[var(--radius-card)] border border-primary/30 bg-primary-tint px-4 py-3 text-sm hover:border-primary">
              <FileSignature className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
              <span>
                <span className="block font-semibold">
                  {toSign} consent form{toSign === 1 ? "" : "s"} to sign
                </span>
                <span className="text-text-muted">Read and sign before your visit to save time at the clinic.</span>
              </span>
            </Link>
          )}
        </div>
      )}

      {review && (
        <Link
          href={reviewBooked ? "/p/visits" : "/p/book"}
          className="flex items-start gap-3 rounded-[var(--radius-card)] border border-primary/30 bg-primary-tint px-4 py-3 text-sm hover:border-primary"
        >
          <CalendarCheck className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
          <span>
            <span className="block font-semibold">Follow-up on {dd(review.date)}</span>
            <span className="text-text-muted">
              {review.why}. {reviewBooked ? "Your visit is booked." : "Tap to book a time that suits you."}
            </span>
          </span>
        </Link>
      )}

      {emiDue && emiPlan && (
        <Link
          href="/p/bills"
          className={`flex items-start justify-between gap-3 rounded-[var(--radius-card)] border px-4 py-3 text-sm ${emiDue.due_date < today ? "border-destructive/40 bg-destructive/10" : "border-primary/30 bg-primary-tint"}`}
        >
          <span>
            <span className="block font-semibold">
              {emiDue.due_date < today ? "EMI instalment overdue" : emiDue.due_date === today ? "EMI instalment due today" : `EMI instalment due ${dd(emiDue.due_date)}`}
            </span>
            <span className="text-text-muted">
              {formatINR(emiDue.amount_paise)} · instalment {emiDue.seq} of {emiPlan.tenure_months} · {emiPlan.provider} loan {emiPlan.reference_no}
            </span>
          </span>
          <span className="shrink-0 text-xs font-semibold text-primary">Details</span>
        </Link>
      )}

      <Card>
        <CardHeader eyebrow="Next visit" title={next && w ? `${w.day} · ${w.time}` : "Nothing booked"} actions={next ? <Badge tone={next.status === "confirmed" ? "info" : "warning"}>{next.status === "confirmed" ? "Confirmed" : next.status === "scheduled" ? "Booked" : "At the clinic"}</Badge> : undefined} />
        <div className="px-5 pb-4 text-sm">
          {next ? (
            <>
              <p>{next.services.join(", ") || "Appointment"}</p>
              <p className="text-text-muted">
                {next.branch}
                {next.doctor ? ` · ${next.doctor}` : ""}
                {next.ref ? ` · ${next.ref}` : ""}
              </p>
              <Link href="/p/visits" className={buttonClass("secondary", "sm", "mt-2")}>
                Reschedule or cancel
              </Link>
            </>
          ) : (
            <Link href="/p/book" className={buttonClass("primary", "sm")}>
              Book a visit online
            </Link>
          )}
        </div>
      </Card>

      {askRating && lastDone && (
        <Card>
          <CardHeader eyebrow="Your last visit" title="How was it?" actions={<Star className="size-5 text-gold" aria-hidden />} />
          <div className="px-5 pb-5">
            <p className="mb-2 text-sm text-text-muted">
              {fmtWhen(lastDone.starts_at).day} · {lastDone.services.join(", ") || lastDone.branch}
            </p>
            <RateVisit appointmentId={lastDone.id} />
          </div>
        </Card>
      )}

      {(packages ?? []).length > 0 && (
        <Card>
          <CardHeader eyebrow="Treatments" title="My packages" actions={<Link href="/p/treatments" className={buttonClass("secondary", "sm")}>All</Link>} />
          <ul className="divide-y divide-border">
            {(packages ?? []).map((pk) => {
              const sessions = (pk.package_instance_sessions ?? []) as { seq: number; name: string; planned_date: string | null; status: SessionStatus }[];
              const prog = packageProgress(sessions);
              return (
                <li key={pk.id} className="px-5 py-3">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="font-semibold">{pk.name}</span>
                    <span className="tabular-nums text-text-muted">
                      {prog.done}/{prog.total}
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-sunken">
                    <div className="h-full rounded-full bg-status-completed" style={{ width: `${prog.percent}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card>
        <CardHeader eyebrow="Updates" title="Latest" actions={<Link href="/p/notifications" className={buttonClass("secondary", "sm")}>All</Link>} />
        {(notes ?? []).length ? (
          <ul className="divide-y divide-border">
            {(notes ?? []).map((n) => (
              <li key={n.id}>
                <Link href={n.link ?? "/p/notifications"} className="block px-5 py-3 text-sm hover:bg-shell">
                  <span className={n.read_at ? "text-text" : "font-semibold text-text"}>{n.title}</span>
                  {n.body && <span className="block text-xs text-text-muted">{n.body}</span>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 pb-4 text-sm text-text-muted">Booking confirmations, new bills and order updates will appear here.</p>
        )}
      </Card>
    </>
  );
}
