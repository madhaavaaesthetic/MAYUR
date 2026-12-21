import type { Metadata } from "next";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { packageProgress, type SessionStatus } from "@/lib/packages";
import { requirePatient } from "@/lib/portal";
import Link from "@/components/ui/link";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Treatments & prescriptions" };

const fmt = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: iso.length === 10 ? "UTC" : "Asia/Kolkata" });

/** My treatments: package progress and next sessions, prescriptions, signed consent forms. */
export default async function TreatmentsPage() {
  const me = await requirePatient();
  const [{ data: packages }, { data: rx }, { data: consents }] = await Promise.all([
    me.supabase.from("package_instances").select("id, name, status, valid_till, package_instance_sessions(seq, name, planned_date, status, completed_at)").order("created_at", { ascending: false }),
    me.supabase.from("prescriptions").select("id, created_at, items").order("created_at", { ascending: false }).limit(50),
    me.supabase.from("consent_acceptances").select("id, accepted_at, method, consent_documents(title, version)").eq("patient_id", me.patientId).order("accepted_at", { ascending: false }),
  ]);
  return (
    <>
      <Link href="/p/journey" className={buttonClass("secondary", "sm", "self-start")}>
        See my treatment chart, visit by visit
      </Link>
      <Card>
        <CardHeader eyebrow="Treatments" title="My packages" />
        {(packages ?? []).length ? (
          <ul className="divide-y divide-border">
            {(packages ?? []).map((pk) => {
              const sessions = [...((pk.package_instance_sessions ?? []) as { seq: number; name: string; planned_date: string | null; status: SessionStatus; completed_at: string | null }[])].sort((a, b) => a.seq - b.seq);
              const prog = packageProgress(sessions);
              return (
                <li key={pk.id} className="px-5 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-semibold">{pk.name}</p>
                    <Badge tone={pk.status === "completed" ? "success" : pk.status === "active" ? "info" : "neutral"}>{pk.status === "active" ? `${prog.done}/${prog.total} done` : pk.status}</Badge>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-sunken">
                    <div className="h-full rounded-full bg-status-completed" style={{ width: `${prog.percent}%` }} />
                  </div>
                  <ol className="mt-3 flex flex-col gap-1 text-xs">
                    {sessions.map((s) => (
                      <li key={s.seq} className="flex justify-between gap-3">
                        <span className={s.status === "completed" ? "text-text-muted line-through" : ""}>
                          {s.seq}. {s.name}
                        </span>
                        <span className="text-text-muted">
                          {s.status === "completed" && s.completed_at ? `done ${fmt(s.completed_at)}` : s.status === "scheduled" ? "booked" : s.planned_date ? `around ${fmt(s.planned_date)}` : s.status}
                        </span>
                      </li>
                    ))}
                  </ol>
                  {pk.valid_till && pk.status === "active" && <p className="mt-2 text-xs text-text-muted">Valid till {fmt(pk.valid_till)}</p>}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-5 pb-4 text-sm text-text-muted">Treatment packages you buy will appear here with your progress.</p>
        )}
      </Card>
      <Card>
        <CardHeader eyebrow="Documents" title="Prescriptions" />
        {(rx ?? []).length ? (
          <ul className="divide-y divide-border">
            {(rx ?? []).map((r) => (
              <li key={r.id}>
                <a href={`/p/rx/${r.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-shell">
                  <span className="min-w-0">
                    <span className="block font-semibold">Prescription · {fmt(r.created_at)}</span>
                    <span className="block truncate text-xs text-text-muted">{(r.items as { drug: string }[]).map((i) => i.drug).join(", ")}</span>
                  </span>
                  <span className="shrink-0 text-xs font-semibold text-peacock">View / print</span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 pb-4 text-sm text-text-muted">Prescriptions your doctor shares will appear here.</p>
        )}
      </Card>
      <Card>
        <CardHeader eyebrow="Consent" title="Forms I signed" />
        {(consents ?? []).length ? (
          <ul className="divide-y divide-border text-sm">
            {(consents ?? []).map((c) => {
              const doc = c.consent_documents as { title: string; version: number } | null;
              return (
                <li key={c.id} className="flex justify-between gap-3 px-5 py-3">
                  <span>
                    {doc?.title ?? "Consent"} <span className="text-xs text-text-muted">v{doc?.version}</span>
                  </span>
                  <span className="text-xs text-text-muted">{fmt(c.accepted_at)}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-5 pb-4 text-sm text-text-muted">Consent forms you sign at the clinic are listed here.</p>
        )}
      </Card>
    </>
  );
}
