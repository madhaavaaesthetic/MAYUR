import type { Metadata } from "next";
import Link from "next/link";
import { Badge, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui/card";
import { CONSENT_KINDS, CONSENT_LANGS, type ConsentKind, type ConsentLang } from "@/config/consents";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";
import { ConsentEditor, ConsentRowActions } from "./editor";

export const metadata: Metadata = { title: "Consent forms" };

const STATUS_TONE = { draft: "warning", published: "success", archived: "neutral" } as const;

export default async function ConsentFormsPage({ searchParams }: { searchParams: Promise<{ edit?: string; new?: string }> }) {
  const ctx = await requirePermission("settings", "view");
  const { edit, new: isNew } = await searchParams;
  const editable = can(ctx, "settings", "edit");
  const supabase = await createClient();
  const [{ data: docs }, { data: services }, { data: counts }] = await Promise.all([
    supabase.from("consent_documents").select("id, kind, lang, title, body, version, status, published_at, updated_at, service_id, services(name)").order("kind").order("updated_at", { ascending: false }),
    supabase.from("services").select("id, name").eq("is_active", true).order("name"),
    supabase.from("consent_acceptances").select("consent_document_id").limit(20000),
  ]);
  const signed = new Map<string, number>();
  for (const c of counts ?? []) signed.set(c.consent_document_id, (signed.get(c.consent_document_id) ?? 0) + 1);
  const editing = edit ? docs?.find((d) => d.id === edit && d.status === "draft") : null;
  const photoLive = (docs ?? []).some((d) => d.kind === "photo" && d.status === "published");

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title="Consent forms"
        actions={
          <Link href="/settings" className="text-sm font-semibold text-peacock hover:underline">
            ← Settings
          </Link>
        }
      />
      <p className="-mt-3 mb-5 max-w-3xl text-sm text-text-muted">
        Write each form as a draft, then publish it. Published text can&apos;t be changed: start a new version and publish that, and the old one is archived. Every signature records the exact version the patient agreed to.
        {photoLive ? " Photo consent is live: photos can only be saved for patients who have signed the current version." : " Once you publish a photo consent, photos can only be saved for patients who have signed it."}
      </p>

      {editable && (editing || isNew) && (
        <Card className="mb-6">
          <CardHeader title={editing ? `Edit draft: ${editing.title}` : "New consent form"} />
          <ConsentEditor
            services={services ?? []}
            initial={
              editing
                ? { id: editing.id, kind: editing.kind as ConsentKind, lang: editing.lang as ConsentLang, serviceId: editing.service_id, title: editing.title, body: editing.body }
                : null
            }
          />
        </Card>
      )}

      <Card>
        <CardHeader
          title={`${docs?.length ?? 0} form${docs?.length === 1 ? "" : "s"}`}
          actions={
            editable &&
            !isNew && (
              <Link href="/settings/consents?new=1" className="text-sm font-semibold text-peacock hover:underline">
                + New form
              </Link>
            )
          }
        />
        {docs?.length ? (
          <ul className="divide-y divide-border">
            {docs.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-text">
                    {d.title} <span className="font-normal text-text-muted">· v{d.status === "draft" ? "–" : d.version}</span>
                  </p>
                  <p className="text-xs text-text-muted">
                    {CONSENT_KINDS[d.kind as ConsentKind]?.label ?? d.kind}
                    {(d.services as { name: string } | null)?.name ? ` · ${(d.services as { name: string }).name}` : ""} · {CONSENT_LANGS[d.lang as ConsentLang] ?? d.lang}
                    {d.published_at ? ` · published ${formatDate(d.published_at)}` : ` · edited ${formatDate(d.updated_at)}`} · {signed.get(d.id) ?? 0} signed
                  </p>
                </div>
                <Badge tone={STATUS_TONE[d.status as keyof typeof STATUS_TONE] ?? "neutral"}>{d.status}</Badge>
                {editable && <ConsentRowActions id={d.id} status={d.status as "draft" | "published" | "archived"} />}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No consent forms yet">Start with the photo consent: it switches on the photo gate for every branch.</EmptyState>
        )}
      </Card>
    </>
  );
}
