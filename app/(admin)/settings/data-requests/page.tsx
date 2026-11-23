import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { redirect } from "next/navigation";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { RequestActions } from "./widgets";
import { BackLink } from "@/components/ui/back-link";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Data requests" };

const KIND: Record<string, string> = { export: "Copy of data", correction: "Correction", erasure: "Deletion" };
const TONE: Record<string, "warning" | "info" | "success" | "neutral"> = { pending: "warning", in_progress: "info", done: "success", rejected: "neutral" };

/** DPDP Act 2023: patients' access / correction / erasure requests (super admin). */
export default async function DataRequestsPage() {
  const ctx = await requireStaff();
  if (!ctx.isSuperAdmin) redirect("/dashboard?denied=1");
  const supabase = await createClient();
  const { data } = await supabase
    .from("data_requests")
    .select("id, kind, status, notes, requested_at, resolved_at, patient_id, patients(code, full_name, phone)")
    .order("requested_at", { ascending: false })
    .limit(200);
  const open = (data ?? []).filter((r) => r.status === "pending" || r.status === "in_progress");
  const closed = (data ?? []).filter((r) => !open.includes(r));
  const Row = ({ r }: { r: NonNullable<typeof data>[number] }) => {
    const p = r.patients as { code: string; full_name: string; phone: string | null } | null;
    const days = Math.floor((Date.now() - new Date(r.requested_at).getTime()) / 86400000);
    return (
      <li className="px-5 py-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={TONE[r.status] ?? "neutral"}>{r.status.replace("_", " ")}</Badge>
          <span className="font-semibold">{KIND[r.kind] ?? r.kind}</span>
          <Link href={`/patients/${r.patient_id}`} className="hover:underline">
            {p?.full_name} <span className="font-mono text-xs text-text-muted">{p?.code}</span>
          </Link>
          <span className="text-text-muted">· {formatDateTime(r.requested_at)}</span>
          {open.includes(r) && days >= 20 && <Badge tone="warning">{days} days old</Badge>}
          <a href={`/patients/${r.patient_id}/export`} className={buttonClass("secondary", "xs", "ml-auto")}>
            Download their data
          </a>
        </div>
        {r.notes && <p className="mt-1 whitespace-pre-wrap text-text-muted">{r.notes}</p>}
        <RequestActions id={r.id} kind={r.kind} status={r.status} patientId={r.patient_id} />
      </li>
    );
  };
  return (
    <>
      <PageHeader eyebrow="Settings · privacy" title="Data requests (DPDP)" back={<BackLink href="/settings">Settings</BackLink>} />
      <p className="-mt-3 mb-5 max-w-3xl text-sm text-text-muted">
        Patients ask from the portal (Me → My data) or at reception. Answer within 30 days. Copies of data can also be downloaded from any patient profile. Erasure keeps bills and clinical records (legal
        retention) but removes everything that identifies the person.
      </p>
      <Card className="mb-5">
        <CardHeader title={`Open (${open.length})`} />
        {open.length ? <ul className="divide-y divide-border">{open.map((r) => <Row key={r.id} r={r} />)}</ul> : <p className="px-5 pb-5 text-sm text-text-muted">No open requests.</p>}
      </Card>
      {closed.length > 0 && (
        <Card>
          <CardHeader title="Closed" />
          <ul className="divide-y divide-border">{closed.map((r) => <Row key={r.id} r={r} />)}</ul>
        </Card>
      )}
    </>
  );
}
