import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { ENQUIRY_SOURCES, ENQUIRY_STATUSES, QUOTE_STATUSES, statusLabel } from "@/config/enquiries";
import { can, requirePermission } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatDateTime, formatPhone } from "@/lib/utils";
import { quoteCatalog } from "../data";
import { ActivityForm, EnquiryUpdate, LinkPatient, QuotationBuilder } from "../widgets";

export const metadata: Metadata = { title: "Enquiry" };

export default async function EnquiryPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("enquiries", "view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: e } = await supabase
    .from("enquiries")
    .select(
      "id, branch_id, name, phone, email, source, interest, service_ids, status, lost_reason, counsellor_id, next_follow_up, notes, created_at, closed_at, patient_id, consultation_id, patients(id, code, full_name), creator:staff_profiles!enquiries_created_by_fkey(full_name), counsellor:staff_profiles!enquiries_counsellor_id_fkey(full_name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!e) notFound();

  const [{ data: acts }, { data: quotes }, { data: counsellors }, { data: services }, candidates, catalog] = await Promise.all([
    supabase.from("enquiry_activities").select("id, kind, text, at, staff_profiles(full_name)").eq("enquiry_id", id).order("at", { ascending: false }),
    supabase.from("quotations").select("id, number, version, title, total_paise, status, valid_till, created_at").eq("enquiry_id", id).order("created_at", { ascending: false }),
    supabase.from("staff_profiles").select("id, full_name").eq("is_active", true).in("role_key", ["counsellor", "branch_manager", "super_admin"]).order("full_name"),
    e.service_ids.length ? supabase.from("services").select("id, name").in("id", e.service_ids) : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    e.patient_id
      ? Promise.resolve([])
      : supabase
          .from("patients")
          .select("id, code, full_name, phone")
          .eq("is_active", true)
          .or(e.phone ? `phone.eq.${e.phone},full_name.ilike.${e.name.replace(/[^\p{L} ]/gu, "")}` : `full_name.ilike.${e.name.replace(/[^\p{L} ]/gu, "")}`)
          .limit(5)
          .then((r) => (r.data ?? []).map((p) => ({ id: p.id, name: `${p.full_name} (${p.code})${p.phone ? ` · ${formatPhone(p.phone)}` : ""}` }))),
    quoteCatalog(e.branch_id),
  ]);

  const patient = e.patients as { id: string; code: string; full_name: string } | null;
  const status = ENQUIRY_STATUSES.find((s) => s.key === e.status);
  const open = e.status !== "won" && e.status !== "lost";
  const canEdit = can(ctx, "enquiries", "edit");
  const canQuote = can(ctx, "enquiries", "create");
  const svcQuery = e.service_ids.length ? `&services=${e.service_ids.join(",")}` : "";

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow={`Enquiry · ${ENQUIRY_SOURCES[e.source as keyof typeof ENQUIRY_SOURCES] ?? e.source} · ${formatDateTime(e.created_at)}`}
        title={e.name}
        actions={
          <Link href="/enquiries" className="text-sm font-semibold text-peacock hover:underline">
            ← Enquiries
          </Link>
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1.25fr_1fr]">
        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title="Requirement" eyebrow={status ? undefined : e.status} actions={<Badge tone={status?.tone ?? "neutral"}>{statusLabel(e.status)}</Badge>} />
            <div className="flex flex-col gap-3 p-5 text-sm">
              <p className="whitespace-pre-wrap">{e.interest}</p>
              {!!services?.length && <p className="text-text-muted">Services: {services.map((s) => s.name).join(", ")}</p>}
              <dl className="grid grid-cols-[120px_1fr] gap-x-3 gap-y-1 text-text-muted">
                <dt>Phone</dt>
                <dd className="text-text">{formatPhone(e.phone)}</dd>
                {e.email && (
                  <>
                    <dt>Email</dt>
                    <dd className="text-text">{e.email}</dd>
                  </>
                )}
                {e.next_follow_up && open && (
                  <>
                    <dt>Follow up</dt>
                    <dd className="text-text">{formatDate(e.next_follow_up)}</dd>
                  </>
                )}
                {e.lost_reason && (
                  <>
                    <dt>Lost because</dt>
                    <dd className="text-text">{e.lost_reason}</dd>
                  </>
                )}
                {e.notes && (
                  <>
                    <dt>Notes</dt>
                    <dd className="text-text">{e.notes}</dd>
                  </>
                )}
                <dt>Counsellor</dt>
                <dd className="text-text">{(e.counsellor as { full_name: string } | null)?.full_name ?? "Not assigned"}</dd>
                <dt>Recorded by</dt>
                <dd className="text-text">{(e.creator as { full_name: string } | null)?.full_name ?? "—"}</dd>
              </dl>
              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                {patient ? (
                  <>
                    <Link href={`/patients/${patient.id}`} className={buttonClass("secondary", "sm")}>
                      {patient.full_name} ({patient.code})
                    </Link>
                    {open && can(ctx, "appointments", "create") && (
                      <Link href={`/appointments/new?branch=${e.branch_id}&patient=${patient.id}${svcQuery}`} className={buttonClass("primary", "sm")}>
                        Book consultation
                      </Link>
                    )}
                  </>
                ) : (
                  <>
                    {can(ctx, "patients", "create") && (
                      <Link href={`/patients/new?enquiry=${e.id}`} className={buttonClass("primary", "sm")}>
                        Register as patient
                      </Link>
                    )}
                    {canEdit && <LinkPatient id={e.id} candidates={candidates} />}
                    <span className="text-xs text-text-muted">Register to book a consultation or bill; a patient with the same mobile is linked automatically.</span>
                  </>
                )}
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Quotations" eyebrow="Versions are kept; the latest supersedes the earlier one" />
            <ul className="divide-y divide-border">
              {(quotes ?? []).map((q) => {
                const st = QUOTE_STATUSES[q.status as keyof typeof QUOTE_STATUSES];
                return (
                  <li key={q.id}>
                    <Link href={`/enquiries/quotations/${q.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm hover:bg-surface-sunken">
                      <span className="font-semibold">
                        {q.number} v{q.version}
                      </span>
                      <span className="min-w-0 flex-1 truncate">{q.title}</span>
                      <span className="tabular-nums">{formatINR(q.total_paise)}</span>
                      <Badge tone={st?.tone ?? "neutral"}>{st?.label ?? q.status}</Badge>
                    </Link>
                  </li>
                );
              })}
              {!quotes?.length && <li className="px-5 py-3 text-sm text-text-muted">No quotation yet.</li>}
            </ul>
            {canQuote && open && (
              <details className="border-t border-border" open={!quotes?.length && e.status !== "new"}>
                <summary className="cursor-pointer px-5 py-3 text-sm font-semibold text-peacock">New quotation</summary>
                <div className="px-5 pb-5">
                  <QuotationBuilder branchId={e.branch_id} enquiryId={e.id} patientId={patient?.id ?? null} catalog={catalog} quotationId={null} editable />
                </div>
              </details>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-5">
          {canEdit && (
            <Card>
              <CardHeader title="Update" eyebrow="Every open enquiry keeps a follow-up date" />
              <div className="p-5">
                <EnquiryUpdate
                  id={e.id}
                  counsellors={(counsellors ?? []).map((c) => ({ id: c.id, name: c.full_name }))}
                  initial={{
                    status: e.status,
                    lostReason: e.lost_reason ?? "",
                    counsellorId: e.counsellor_id ?? "",
                    nextFollowUp: e.next_follow_up ?? "",
                    interest: e.interest,
                    notes: e.notes ?? "",
                  }}
                />
              </div>
            </Card>
          )}
          <Card>
            <CardHeader title="Follow-up log" />
            {canEdit && (
              <div className="border-b border-border p-4">
                <ActivityForm id={e.id} open={open} />
              </div>
            )}
            <ol className="divide-y divide-border">
              {(acts ?? []).map((a) => (
                <li key={a.id} className="px-5 py-2.5 text-sm">
                  <div className="flex items-center gap-2 text-xs text-text-muted">
                    <span className="font-semibold uppercase tracking-wide">{a.kind}</span>
                    <span>{formatDateTime(a.at)}</span>
                    <span>· {(a.staff_profiles as { full_name: string } | null)?.full_name ?? "system"}</span>
                  </div>
                  <p className={a.kind === "status" || a.kind === "quotation" ? "text-text-muted" : "whitespace-pre-wrap"}>{a.text}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </div>
  );
}
