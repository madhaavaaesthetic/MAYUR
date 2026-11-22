import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { ServiceSopForm } from "./service-sop-form";

export const metadata: Metadata = { title: "Service protocol" };

export default async function ServiceSopPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("catalog", "view");
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: s }, { data: kinds }] = await Promise.all([
    supabase.from("services").select("id, name, equipment_kind, preparation, aftercare, protocol, portal_bookable").eq("id", id).maybeSingle(),
    supabase.from("equipment").select("kind").not("kind", "is", null),
  ]);
  if (!s) notFound();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow="Service · centrally approved protocol"
        title={s.name}
        actions={
          <Link href="/catalog" className="text-sm font-semibold text-peacock hover:underline">
            ← Catalog
          </Link>
        }
      />
      <p className="-mt-3 mb-5 text-sm text-text-muted">
        Approved by the Medical Director and used in every branch (SOP: clinical protocols cannot be modified independently). Preparation is shown when booking; aftercare and the protocol appear on the treatment record.
      </p>
      <ServiceSopForm
        serviceId={s.id}
        canEdit={can(ctx, "catalog", "edit")}
        equipmentKinds={[...new Set((kinds ?? []).map((k) => k.kind!).filter(Boolean))].sort()}
        initial={{ equipmentKind: s.equipment_kind ?? "", preparation: s.preparation ?? "", aftercare: s.aftercare ?? "", protocol: s.protocol ?? "", portalBookable: s.portal_bookable }}
      />
    </div>
  );
}
