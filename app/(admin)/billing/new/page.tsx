import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/card";
import { can, requirePermission } from "@/lib/auth/staff";
import type { DraftLine } from "@/lib/invoice";
import { createClient } from "@/lib/supabase/server";
import { InvoiceBuilder, type CatalogItem, type PatientPick } from "./invoice-builder";

export const metadata: Metadata = { title: "New invoice" };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ patient?: string; appointment?: string; plan?: string }> }) {
  const ctx = await requirePermission("billing", "create");
  const sp = await searchParams;
  const supabase = await createClient();
  const branchIds = ctx.branches.map((b) => b.id);

  const [{ data: services }, { data: svcPrices }, { data: packages }, { data: pkgPrices }, { data: staff }, { data: setting }] = await Promise.all([
    supabase.from("services").select("id, code, name, sac_code, gst_rate").eq("is_active", true).order("name"),
    supabase.from("service_branch_prices").select("service_id, branch_id, price_paise").in("branch_id", branchIds).eq("is_available", true),
    supabase.from("packages").select("id, code, name, gst_rate, total_sessions").eq("is_active", true).order("name"),
    supabase.from("package_branch_prices").select("package_id, branch_id, price_paise").in("branch_id", branchIds).eq("is_available", true),
    supabase.from("staff_profiles").select("id, full_name, role_key, home_branch_id").eq("is_active", true).order("full_name"),
    supabase.from("settings").select("value").is("branch_id", null).eq("key", "billing.round_to_rupee").maybeSingle(),
  ]);

  const catalog: CatalogItem[] = [
    ...(services ?? []).map((s) => ({
      kind: (s.code === "CONSULT" ? "consultation" : "service") as CatalogItem["kind"],
      id: s.id,
      name: s.name,
      sacCode: s.sac_code,
      gstPct: Number(s.gst_rate),
      prices: Object.fromEntries((svcPrices ?? []).filter((p) => p.service_id === s.id).map((p) => [p.branch_id, p.price_paise])),
    })),
    ...(packages ?? []).map((p) => ({
      kind: "package" as const,
      id: p.id,
      name: `${p.name} (${p.total_sessions} sessions)`,
      sacCode: null,
      gstPct: Number(p.gst_rate),
      prices: Object.fromEntries((pkgPrices ?? []).filter((x) => x.package_id === p.id).map((x) => [x.branch_id, x.price_paise])),
    })),
  ];

  // Prefill from an appointment ("Bill this visit") or a patient profile.
  let patient: PatientPick | null = null;
  let branchId = ctx.activeBranch?.id ?? ctx.staff.homeBranchId;
  let appointmentId: string | null = null;
  let lines: DraftLine[] = [];
  let salespersonId: string | null = null;

  if (sp.appointment) {
    const { data: ap } = await supabase
      .from("appointments")
      .select("id, branch_id, staff_id, patients(id, code, full_name, phone), appointment_services(service_id)")
      .eq("id", sp.appointment)
      .maybeSingle();
    const p = ap?.patients as { id: string; code: string; full_name: string; phone: string | null } | null;
    if (ap && p && branchIds.includes(ap.branch_id)) {
      appointmentId = ap.id;
      branchId = ap.branch_id;
      patient = { id: p.id, code: p.code, name: p.full_name, phone: p.phone };
      salespersonId = ap.staff_id;
      lines = ((ap.appointment_services ?? []) as { service_id: string }[]).flatMap(({ service_id }) => {
        const c = catalog.find((x) => x.id === service_id);
        if (!c) return [];
        return [{ kind: c.kind, refId: c.id, description: c.name, sacCode: c.sacCode, qty: 1, ratePaise: c.prices[ap.branch_id] ?? 0, discount: null, gstPct: c.gstPct, mode: "incl" as const, taxable: c.gstPct > 0, performedBy: ap.staff_id }];
      });
    }
  } else if (sp.patient) {
    const { data: p } = await supabase.from("patients").select("id, code, full_name, phone").eq("id", sp.patient).maybeSingle();
    if (p) patient = { id: p.id, code: p.code, name: p.full_name, phone: p.phone };
    // From a treatment plan: one line per planned procedure, at the planned price (GST from the catalog).
    if (p && sp.plan) {
      const { data: plan } = await supabase
        .from("treatment_plans")
        .select("branch_id, treatment_plan_items(sort, kind, ref_id, description, params, sessions, price_paise)")
        .eq("id", sp.plan)
        .eq("patient_id", p.id)
        .maybeSingle();
      if (plan && branchIds.includes(plan.branch_id)) {
        branchId = plan.branch_id;
        lines = [...((plan.treatment_plan_items ?? []) as { sort: number; kind: string; ref_id: string | null; description: string; params: { label: string; value: string }[]; sessions: number; price_paise: number }[])]
          .sort((x, y) => x.sort - y.sort)
          .map((i) => {
            const c = catalog.find((x) => x.id === i.ref_id);
            const detail = i.params.filter((q) => q.value).map((q) => `${q.label} ${q.value}`).join(", ");
            const gst = c?.gstPct ?? 18;
            return {
              kind: (c?.kind ?? "other") as DraftLine["kind"],
              refId: c?.id ?? null,
              description: `${i.description}${i.sessions > 1 ? ` (${i.sessions} sessions)` : ""}${detail ? ` — ${detail}` : ""}`.slice(0, 200),
              sacCode: c?.sacCode ?? null,
              qty: 1,
              ratePaise: i.price_paise,
              discount: null,
              gstPct: gst,
              mode: "incl" as const,
              taxable: gst > 0,
              performedBy: null,
            };
          });
      }
    }
  }

  return (
    <>
      <PageHeader eyebrow="Billing" title="New invoice" />
      <InvoiceBuilder
        branches={ctx.branches}
        initialBranchId={branchIds.includes(branchId) ? branchId : branchIds[0]!}
        catalog={catalog}
        staff={(staff ?? []).map((s) => ({ id: s.id, name: s.full_name, role: s.role_key }))}
        initialPatient={patient}
        initialLines={lines}
        appointmentId={appointmentId}
        initialSalespersonId={salespersonId}
        roundToRupee={setting?.value !== false}
        canOverrideDiscount={can(ctx, "billing", "discount_override")}
      />
    </>
  );
}
