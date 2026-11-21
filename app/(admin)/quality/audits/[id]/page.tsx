import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, PageHeader } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";
import { AuditRunner } from "../../widgets";

export const metadata: Metadata = { title: "Audit" };

type Row = { area: string; question: string; result: string | null; note: string | null };

export default async function AuditPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermission("audits", "view");
  const { id } = await params;
  const supabase = await createClient();
  const { data: a } = await supabase.from("audits").select("id, audit_date, status, score_pct, results, audit_templates(title, responsible), branches(name), staff_profiles(full_name)").eq("id", id).maybeSingle();
  if (!a) notFound();
  const t = a.audit_templates as { title: string; responsible: string } | null;
  const rows = (a.results ?? []) as Row[];
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow={`${(a.branches as { name: string } | null)?.name ?? ""} · ${formatDate(a.audit_date)} · ${(a.staff_profiles as { full_name: string } | null)?.full_name ?? ""}`}
        title={t?.title ?? "Audit"}
        actions={
          <Link href="/quality?tab=audits" className="text-sm font-semibold text-peacock hover:underline">
            ← Audits
          </Link>
        }
      />
      <Card className="p-5">
        {a.status === "completed" ? (
          <>
            <p className="mb-3 text-sm">
              Completed · score <strong>{a.score_pct ?? "—"}%</strong>. Non-compliances became observations under Audits &amp; actions.
            </p>
            <ol className="divide-y divide-border">
              {rows.map((r, i) => (
                <li key={i} className="flex flex-wrap items-start gap-3 py-2 text-sm">
                  <Badge tone={r.result === "pass" ? "success" : r.result === "fail" ? "danger" : "neutral"}>{r.result === "pass" ? "Compliant" : r.result === "fail" ? "Non-compliant" : "N/A"}</Badge>
                  <span className="min-w-0 flex-1">
                    {r.question}
                    {r.note && <span className="block text-xs text-text-muted">{r.note}</span>}
                  </span>
                </li>
              ))}
            </ol>
          </>
        ) : (
          <AuditRunner auditId={a.id} initial={rows} />
        )}
      </Card>
    </div>
  );
}
