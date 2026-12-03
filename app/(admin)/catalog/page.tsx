import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";
import { CatalogForm, NewCatalogItem, type CatalogRow } from "./catalog-form";

export const metadata: Metadata = { title: "Services & Packages" };

export default async function CatalogPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const ctx = await requirePermission("catalog", "view");
  const { view = "services" } = await searchParams;
  const supabase = await createClient();
  const editable = can(ctx, "catalog", "edit");
  const branches = ctx.branches.map((b) => ({ id: b.id, code: b.code }));

  // Which treatments each package's session plan uses: shown on both tabs, so a package and its
  // treatment are always visible together.
  const [{ data: services }, { data: packages }, { data: categories }, { data: planLinks }] = await Promise.all([
    supabase.from("services").select("id, code, name, description, duration_minutes, gst_rate, is_active, service_categories(name, sort)").order("name"),
    supabase.from("packages").select("id, code, name, description, total_sessions, gst_rate, is_active, service_categories(name, sort)").order("name"),
    supabase.from("service_categories").select("id, name, sort").eq("is_active", true).order("sort"),
    supabase.from("package_session_template_services").select("service_id, package_session_templates(package_id)"),
  ]);
  const links = (planLinks ?? []).flatMap((l) => {
    const t = l.package_session_templates as { package_id: string } | null;
    return t ? [{ serviceId: l.service_id, packageId: t.package_id }] : [];
  });
  const serviceName = new Map((services ?? []).map((s) => [s.id, s.name]));
  const packageName = new Map((packages ?? []).map((p) => [p.id, p.name]));
  const linked = (ids: string[], names: Map<string, string>) =>
    [...new Set(ids)].flatMap((id) => (names.has(id) ? [{ id, name: names.get(id)! }] : [])).sort((a, b) => a.name.localeCompare(b.name));

  let rows: CatalogRow[];
  if (view === "packages") {
    const [{ data: prices }, { data: templates }] = await Promise.all([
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
          links: linked(links.filter((l) => l.packageId === p.id).map((l) => l.serviceId), serviceName),
          gst: Number(p.gst_rate),
          active: p.is_active,
          prices: Object.fromEntries((prices ?? []).filter((x) => x.package_id === p.id).map((x) => [x.branch_id, x.price_paise])),
        };
      })
      .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  } else {
    const { data: prices } = await supabase.from("service_branch_prices").select("service_id, branch_id, price_paise");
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
          links: linked(links.filter((l) => l.serviceId === s.id).map((l) => l.packageId), packageName),
          gst: Number(s.gst_rate),
          active: s.is_active,
          prices: Object.fromEntries((prices ?? []).filter((x) => x.service_id === s.id).map((x) => [x.branch_id, x.price_paise])),
        };
      })
      .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
  }
  const kind = view === "packages" ? "package" : "service";
  const pickable = (services ?? [])
    .filter((s) => s.is_active)
    .map((s) => {
      const cat = s.service_categories as { name: string; sort: number } | null;
      return { id: s.id, name: s.name, category: cat?.name ?? "Other", sort: cat?.sort ?? 99, duration: s.duration_minutes, gst: Number(s.gst_rate) };
    })
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));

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
      {editable && (
        <NewCatalogItem key={kind} kind={kind} categories={(categories ?? []).map((c) => ({ id: c.id, name: c.name }))} services={pickable} branches={branches} />
      )}
      <Card>
        <CardHeader
          title={view === "packages" ? `${rows.length} packages` : `${rows.length} services`}
          eyebrow={view === "packages" ? "Website drafts are inactive until priced" : "Notes show the website's market guide prices"}
        />
        {/* Keyed by the rows, so a newly added service or package joins the table. */}
        <CatalogForm key={`${kind}:${rows.map((r) => r.id).join(",")}`} kind={kind} rows={rows} branches={branches} editable={editable} />
      </Card>
    </>
  );
}
