import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/card";
import type { Mark } from "@/components/clinical/markup-canvas";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { PlanEditor, type CatalogOption, type PhotoOption } from "./plan-editor";

export const metadata: Metadata = { title: "Treatment plan" };

export default async function PlanPage({ params, searchParams }: { params: Promise<{ id: string; planId: string }>; searchParams: Promise<{ consultation?: string }> }) {
  const ctx = await requirePermission("clinical", "view");
  const { id, planId } = await params;
  const { consultation } = await searchParams;
  const supabase = await createClient();
  const isNew = planId === "new";
  if (isNew && !can(ctx, "clinical", "create")) notFound();

  const [{ data: patient }, { data: plan }] = await Promise.all([
    supabase.from("patients").select("id, full_name, code, business_id, registered_branch_id").eq("id", id).maybeSingle(),
    isNew
      ? Promise.resolve({ data: null })
      : supabase
          .from("treatment_plans")
          .select("*, treatment_plan_items(id, sort, kind, ref_id, description, params, body_part_ids, sessions, price_paise, notes)")
          .eq("id", planId)
          .eq("patient_id", id)
          .maybeSingle(),
  ]);
  if (!patient || (!isNew && !plan)) notFound();
  const branchId = plan?.branch_id ?? (ctx.activeBranch && ctx.branches.some((b) => b.id === ctx.activeBranch!.id) ? ctx.activeBranch.id : patient.registered_branch_id);

  const [{ data: services }, { data: svcPrices }, { data: packages }, { data: pkgPrices }, { data: bodyParts }, { data: photos }] = await Promise.all([
    supabase.from("services").select("id, name").eq("is_active", true).order("name"),
    supabase.from("service_branch_prices").select("service_id, price_paise").eq("branch_id", branchId),
    supabase.from("packages").select("id, name").eq("is_active", true).order("name"),
    supabase.from("package_branch_prices").select("package_id, price_paise").eq("branch_id", branchId),
    supabase.from("body_parts").select("id, name, parent_id").eq("is_active", true).order("sort"),
    supabase.from("photos").select("id, file_path, kind, angle, taken_at").eq("patient_id", id).eq("is_active", true).order("taken_at", { ascending: false }).limit(30),
  ]);
  const catalog: CatalogOption[] = [
    ...(services ?? []).map((s) => ({ kind: "service" as const, id: s.id, name: s.name, pricePaise: (svcPrices ?? []).find((p) => p.service_id === s.id)?.price_paise ?? null })),
    ...(packages ?? []).map((p) => ({ kind: "package" as const, id: p.id, name: p.name, pricePaise: (pkgPrices ?? []).find((x) => x.package_id === p.id)?.price_paise ?? null })),
  ];
  const paths = (photos ?? []).map((p) => p.file_path);
  const { data: signed } = paths.length ? await supabase.storage.from("clinical-photos").createSignedUrls(paths, 3600) : { data: [] };
  const urlOf = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const photoOptions: PhotoOption[] = (photos ?? []).map((p) => ({ id: p.id, path: p.file_path, url: urlOf.get(p.file_path) ?? null, label: `${p.kind} · ${p.angle} · ${new Date(p.taken_at).toLocaleDateString("en-IN")}` }));
  const items = [...((plan?.treatment_plan_items ?? []) as { id: string; sort: number; kind: "service" | "package" | "product" | "other"; ref_id: string | null; description: string; params: { label: string; value: string }[]; body_part_ids: string[]; sessions: number; price_paise: number; notes: string | null }[])].sort((a, b) => a.sort - b.sort);

  return (
    <div>
      <PageHeader
        eyebrow={isNew ? "New treatment plan" : "Treatment plan"}
        title={patient.full_name}
        actions={
          <Link href={`/patients/${patient.id}?tab=clinical`} className="text-sm font-semibold text-peacock hover:underline">
            ← Patient
          </Link>
        }
      />
      <PlanEditor
        planId={plan?.id ?? null}
        patient={{ id: patient.id, name: patient.full_name, code: patient.code }}
        branchId={branchId}
        businessId={patient.business_id}
        consultationId={plan?.consultation_id ?? consultation ?? null}
        catalog={catalog}
        bodyParts={(bodyParts ?? []).map((b) => ({ id: b.id, name: b.name, parentId: b.parent_id }))}
        photos={photoOptions}
        canWrite={can(ctx, "clinical", isNew ? "create" : "edit")}
        initial={{
          title: plan?.title ?? "Treatment plan",
          status: (plan?.status as "draft") ?? "draft",
          photoId: plan?.photo_id ?? null,
          baseDiagram: plan?.base_diagram === "scalp_top" ? "scalp_top" : "face_front",
          markup: (plan?.markup ?? []) as Mark[],
          notes: plan?.notes ?? "",
          items: items.map((i) => ({ id: i.id, kind: i.kind, refId: i.ref_id, description: i.description, params: i.params, bodyPartIds: i.body_part_ids, sessions: i.sessions, pricePaise: i.price_paise, notes: i.notes })),
        }}
      />
    </div>
  );
}
