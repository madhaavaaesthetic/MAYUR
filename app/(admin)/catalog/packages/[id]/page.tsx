import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { SessionPlan } from "./session-plan";

export const metadata: Metadata = { title: "Package sessions" };

export default async function PackagePlanPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("catalog", "view");
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: pkg }, { data: templates }, { data: services }] = await Promise.all([
    supabase.from("packages").select("id, name, total_sessions, validity_days").eq("id", id).maybeSingle(),
    supabase.from("package_session_templates").select("seq, name, gap_days, package_session_template_services(service_id)").eq("package_id", id).order("seq"),
    supabase.from("services").select("id, name, duration_minutes, service_categories(name, sort)").eq("is_active", true).order("name"),
  ]);
  if (!pkg) notFound();
  const svc = (services ?? [])
    .map((s) => ({ id: s.id, name: s.name, duration: s.duration_minutes, category: (s.service_categories as { name: string } | null)?.name ?? "Other", sort: (s.service_categories as { sort: number } | null)?.sort ?? 99 }))
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow="Package session plan"
        title={pkg.name}
        actions={
          <Link href="/catalog?view=packages" className="text-sm font-semibold text-peacock hover:underline">
            ← Packages
          </Link>
        }
      />
      <p className="-mt-3 mb-5 text-sm text-text-muted">
        Sessions are planned from these gap days when the package is sold. Moving one session later shifts the rest automatically.
        {pkg.validity_days ? ` Valid for ${pkg.validity_days} days.` : ""}
      </p>
      <SessionPlan
        packageId={pkg.id}
        services={svc}
        canEdit={can(ctx, "catalog", "edit")}
        initial={(templates ?? []).map((t) => ({
          name: t.name,
          gapDays: t.gap_days,
          serviceIds: ((t.package_session_template_services ?? []) as { service_id: string }[]).map((x) => x.service_id),
        }))}
      />
    </div>
  );
}
