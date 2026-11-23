import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { saveCatalog } from "./actions";
import { CatalogForm, type CatalogRow } from "./catalog-form";

export const metadata: Metadata = { title: "Services & Packages" };

export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const ctx = await requirePermission("catalog", "view");
  const { view = "services" } = await searchParams;
  const supabase = await createClient();
  const editable = can(ctx, "catalog", "edit");
  const branches = ctx.branches.map((b) => ({ id: b.id, code: b.code }));

  let rows: CatalogRow[];
  if (view === "packages") {
    const [{ data: packages }, { data: prices }, { data: templates }] = await Promise.all([
      supabase.from("packages").select("id, code, name, description, total_sessions, gst_rate, is_active, service_categories(name, sort)").order("name"),
      supabase.from("package_branch_prices").select("package_id, branch_id, price_paise"),
      supabase.from("package_session_templates").select("package_id, seq, gap_days"),
    ]);
    rows = (packages ?? [])
      .map((p) => {
        const gaps = [...new Set((templates ?? []).filter((t) => t.package_id === p.id && t.seq > 1).map((t) => t.gap_days))];
        const cat = p.service_categories as { name: string; sort: number } | null;
        return {
          id: p.id,
          code: p.code,
          name: p.name,
          group: cat?.name ?? "Other",
          sort: cat?.sort ?? 99,
          note: p.description,
          sessions: `${p.total_sessions}${gaps.length === 1 ? ` · every ${gaps[0]} d` : ""}`,
          gst: Number(p.gst_rate),
          active: p.is_active,
          prices: Object.fromEntries((prices ?? []).filter((x) => x.package_id === p.id).map((x) => [x.branch_id, x.price_paise])),
        };
      })
      .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  } else {
    const [{ data: services }, { data: prices }] = await Promise.all([
      supabase.from("services").select("id, code, name, description, duration_minutes, gst_rate, is_active, service_categories(name, sort)").order("name"),
      supabase.from("service_branch_prices").select("service_id, branch_id, price_paise"),
    ]);
    rows = (services ?? [])
      .map((s) => {
        const cat = s.service_categories as { name: string; sort: number } | null;
        return {
          id: s.id,
          code: s.code,
          name: s.name,
          group: cat?.name ?? "Other",
          sort: cat?.sort ?? 99,
          note: s.description,
          duration: s.duration_minutes,
          gst: Number(s.gst_rate),
          active: s.is_active,
          prices: Object.fromEntries((prices ?? []).filter((x) => x.service_id === s.id).map((x) => [x.branch_id, x.price_paise])),
        };
      })
      .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  }

  return (
    <>
      <PageHeader eyebrow="Catalog" title="Services & Packages" />
      <nav className="mb-5 flex gap-1 border-b border-border" aria-label="Catalog">
        {[
          { key: "services", label: "Services" },
          { key: "packages", label: "Packages" },
        ].map((t) => (
          <Link
            key={t.key}
            href={`/catalog?view=${t.key}`}
            aria-current={view === t.key ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-4 py-2.5 text-sm",
              view === t.key ? "border-accent font-semibold text-text" : "border-transparent text-text-muted hover:text-text",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <Card>
        <CardHeader
          title={view === "packages" ? `${rows.length} packages` : `${rows.length} services`}
          eyebrow={view === "packages" ? "Website drafts are inactive until priced" : "Notes show the website's market guide prices"}
        />
        <CatalogForm
          action={saveCatalog.bind(null, view === "packages" ? "package" : "service")}
          rows={rows}
          branches={branches}
          editable={editable}
          showDuration={view !== "packages"}
        />
      </Card>
    </>
  );
}
