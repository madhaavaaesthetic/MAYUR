import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/card";
import { REVENUE_SOURCES } from "@/config/billing";
import { can, requirePermission } from "@/lib/auth/staff";
import type { DraftLine } from "@/lib/invoice";
import { createClient } from "@/lib/supabase/server";
import { InvoiceBuilder, type PatientPick } from "./invoice-builder";
import { loadBillingCatalog } from "./catalog";

export const metadata: Metadata = { title: "New invoice" };

const ENQUIRY_TO_REVENUE: Record<string, string> = { walk_in: "Walk-in", referral: "Referral", website: "Website", instagram: "Instagram", facebook: "Facebook", google: "Google", doctor: "Doctor referral", call: "Other", whatsapp: "Other", other: "Other" };
type QuoteItem = { kind?: string; ref_id?: string | null; description: string; sessions?: number | null; qty?: number; rate_paise?: number; discount_pct?: number };

export default async function NewInvoicePage({ searchParams }: { searchParams: Promise<{ patient?: string; appointment?: string; plan?: string; rx?: string; quote?: string; order?: string }> }) {
  const ctx = await requirePermission("billing", "create");
  const sp = await searchParams;
  const supabase = await createClient();
  const branchIds = ctx.branches.map((b) => b.id);

  const { catalog, consumables, products, staff, roundToRupee } = await loadBillingCatalog(supabase, branchIds);

  // Prefill from an appointment ("Bill this visit") or a patient profile.
  let patient: PatientPick | null = null;
  let branchId = ctx.activeBranch?.id ?? ctx.staff.homeBranchId;
  let appointmentId: string | null = null;
  let lines: DraftLine[] = [];
  let salespersonId: string | null = null;
  let prescriptionId: string | null = null;
  let quotationId: string | null = null;
  let quoteSource: string | undefined;
  let shopOrderId: string | null = null;
  let orderNote: string | null = null;

  if (sp.order) {
    // Hand over a patient-portal shop order: its lines at the order price; a promo discount is spread over the lines.
    const { data: o } = await supabase
      .from("shop_orders")
      .select("id, branch_id, status, pay_mode, paid_at, discount_paise, subtotal_paise, patients(id, code, full_name, phone), shop_order_items(product_id, name, qty, rate_paise, gst_pct, total_paise)")
      .eq("id", sp.order)
      .maybeSingle();
    const p = o?.patients as { id: string; code: string; full_name: string; phone: string | null } | null;
    if (o && p && branchIds.includes(o.branch_id) && ["placed", "paid", "ready"].includes(o.status)) {
      shopOrderId = o.id;
      branchId = o.branch_id;
      patient = { id: p.id, code: p.code, name: p.full_name, phone: p.phone };
      quoteSource = "Existing patient";
      const items = (o.shop_order_items ?? []) as { product_id: string; name: string; qty: number; rate_paise: number; gst_pct: number; total_paise: number }[];
      let left = o.discount_paise;
      lines = items.map((i, n): DraftLine => {
        const share = n === items.length - 1 ? left : Math.round((o.discount_paise * i.total_paise) / Math.max(1, o.subtotal_paise));
        left -= share;
        const prod = (products ?? []).find((x) => x.id === i.product_id);
        const gst = Number(i.gst_pct);
        return {
          kind: "product",
          refId: i.product_id,
          description: i.name,
          sacCode: prod?.hsn ?? null,
          qty: i.qty,
          ratePaise: i.rate_paise,
          discount: share > 0 ? { kind: "amount", paise: share } : null,
          gstPct: gst,
          mode: "incl",
          taxable: gst > 0,
          performedBy: null,
        };
      });
      orderNote = o.paid_at ? "Paid online: the amount is in the patient's wallet. Take payment with the Wallet method." : "Collect payment at handover.";
    }
  } else if (sp.quote) {
    // Convert an accepted / sent quotation: its lines at the quoted rate and discount (GST from the catalog).
    const { data: q } = await supabase
      .from("quotations")
      .select("id, branch_id, status, items, patients(id, code, full_name, phone), enquiries(source)")
      .eq("id", sp.quote)
      .maybeSingle();
    const p = q?.patients as { id: string; code: string; full_name: string; phone: string | null } | null;
    if (q && p && branchIds.includes(q.branch_id) && ["draft", "sent", "accepted"].includes(q.status)) {
      quotationId = q.id;
      quoteSource = ENQUIRY_TO_REVENUE[(q.enquiries as { source: string } | null)?.source ?? ""] ?? "Existing patient";
      branchId = q.branch_id;
      patient = { id: p.id, code: p.code, name: p.full_name, phone: p.phone };
      lines = ((q.items ?? []) as QuoteItem[]).map((i): DraftLine => {
        const c = i.ref_id ? catalog.find((x) => x.id === i.ref_id) : undefined;
        const gst = c?.gstPct ?? 18;
        const pct = Number(i.discount_pct ?? 0);
        return {
          kind: (c?.kind ?? "other") as DraftLine["kind"],
          refId: c?.id ?? null,
          description: `${i.description}${i.sessions ? ` (${i.sessions} sessions)` : ""}`.slice(0, 200),
          sacCode: c?.sacCode ?? null,
          qty: Number(i.qty ?? 1),
          ratePaise: Number(i.rate_paise ?? 0),
          discount: pct > 0 ? { kind: "percent", pct } : null,
          gstPct: gst,
          mode: "incl",
          taxable: gst > 0,
          performedBy: null,
        };
      });
    }
  } else if (sp.appointment) {
    const { data: ap } = await supabase
      .from("appointments")
      .select("id, branch_id, staff_id, starts_at, patients(id, code, full_name, phone), appointment_services(service_id)")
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

      // One bill for the whole day's visit: the patient's other appointments here today that aren't
      // billed yet (e.g. the procedure the doctor prescribed after the consultation) join this invoice,
      // and everything recorded as used in their treatments is listed at the end, prices editable.
      const day = new Date(ap.starts_at).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
      const [{ data: sameDay }, { data: billed }] = await Promise.all([
        supabase
          .from("appointments")
          .select("id, staff_id, appointment_services(service_id)")
          .eq("patient_id", p.id)
          .eq("branch_id", ap.branch_id)
          .neq("id", ap.id)
          .in("status", ["checked_in", "engaged", "completed"])
          .gte("starts_at", `${day}T00:00:00+05:30`)
          .lt("starts_at", `${day}T23:59:59+05:30`),
        supabase.from("invoices").select("appointment_id").eq("patient_id", p.id).neq("status", "void").not("appointment_id", "is", null),
      ]);
      const billedIds = new Set((billed ?? []).map((b) => b.appointment_id));
      const extraVisits = (sameDay ?? []).filter((x) => !billedIds.has(x.id));
      for (const x of extraVisits) {
        for (const { service_id } of (x.appointment_services ?? []) as { service_id: string }[]) {
          const c = catalog.find((y) => y.id === service_id);
          if (!c || lines.some((l) => l.refId === c.id)) continue;
          lines.push({ kind: c.kind, refId: c.id, description: c.name, sacCode: c.sacCode, qty: 1, ratePaise: c.prices[ap.branch_id] ?? 0, discount: null, gstPct: c.gstPct, mode: "incl" as const, taxable: c.gstPct > 0, performedBy: x.staff_id });
        }
      }
      const visitIds = [ap.id, ...extraVisits.map((x) => x.id)];
      const { data: tx } = await supabase.from("treatment_records").select("products").in("appointment_id", visitIds);
      const used = new Map<string, number>();
      for (const r of tx ?? []) for (const u of (r.products ?? []) as { product_id: string; qty: number }[]) used.set(u.product_id, (used.get(u.product_id) ?? 0) + Number(u.qty));
      if (used.size) {
        const { data: prods } = await supabase.from("products").select("id, name, strength, unit, hsn, gst_pct, selling_price_paise, cost_paise").in("id", [...used.keys()]);
        for (const pr of prods ?? []) {
          const gst = Number(pr.gst_pct);
          // Plain line (not a stock line): the treatment record already took this from stock.
          lines.push({
            kind: "other",
            refId: null,
            description: `${[pr.name, pr.strength].filter(Boolean).join(" ")} (${pr.unit}) · used in treatment`,
            sacCode: pr.hsn,
            qty: used.get(pr.id)!,
            ratePaise: pr.selling_price_paise || pr.cost_paise || 0,
            discount: null,
            gstPct: gst,
            mode: "incl" as const,
            taxable: gst > 0,
            performedBy: null,
          });
        }
      }
    }
  } else if (sp.rx) {
    // Dispense a prescription: each medicine matched to a pharmacy product by name / salt.
    const { data: rx } = await supabase.from("prescriptions").select("id, branch_id, items, dispensed_invoice_id, patients(id, code, full_name, phone)").eq("id", sp.rx).maybeSingle();
    const p = rx?.patients as { id: string; code: string; full_name: string; phone: string | null } | null;
    if (rx && p && !rx.dispensed_invoice_id && branchIds.includes(rx.branch_id)) {
      prescriptionId = rx.id;
      branchId = rx.branch_id;
      patient = { id: p.id, code: p.code, name: p.full_name, phone: p.phone };
      const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
      lines = ((rx.items ?? []) as { drug: string; strength?: string }[]).flatMap((it): DraftLine[] => {
        const d = norm(it.drug);
        const prod = (products ?? []).find((x) => norm(x.name) === d || (x.generic_name && norm(x.generic_name) === d)) ?? (products ?? []).find((x) => d && (norm(x.name).includes(d) || d.includes(norm(x.name))));
        if (!prod) return [{ kind: "product" as const, refId: null, description: `${it.drug}${it.strength ? ` ${it.strength}` : ""} (not in stock list)`, sacCode: null, qty: 1, ratePaise: 0, discount: null, gstPct: 12, mode: "incl" as const, taxable: true, performedBy: null }];
        return [{ kind: "product" as const, refId: prod.id, description: [prod.name, prod.strength].filter(Boolean).join(" "), sacCode: prod.hsn, qty: 1, ratePaise: prod.selling_price_paise, discount: null, gstPct: Number(prod.gst_pct), mode: "incl" as const, taxable: Number(prod.gst_pct) > 0, performedBy: null }];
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

  // Revenue source default: "Existing patient" once they have been billed; else how they first came to us.
  if (!quoteSource && patient) {
    const { count } = await supabase.from("invoices").select("id", { count: "exact", head: true }).eq("patient_id", patient.id).neq("status", "void");
    if (count) quoteSource = "Existing patient";
    else {
      const { data: ps } = await supabase.from("patients").select("source").eq("id", patient.id).maybeSingle();
      if (ps?.source && (REVENUE_SOURCES as readonly string[]).includes(ps.source)) quoteSource = ps.source;
    }
  }

  return (
    <>
      <PageHeader eyebrow="Billing" title="New invoice" />
      {orderNote && <p className="-mt-3 mb-4 rounded-[var(--radius-control)] bg-primary-tint px-4 py-2 text-sm text-peacock-deep">Shop order · {orderNote}</p>}
      <InvoiceBuilder
        branches={ctx.branches}
        initialBranchId={branchIds.includes(branchId) ? branchId : branchIds[0]!}
        catalog={catalog}
        consumables={consumables}
        staff={staff}
        initialPatient={patient}
        initialLines={lines}
        appointmentId={appointmentId}
        prescriptionId={prescriptionId}
        quotationId={quotationId}
        shopOrderId={shopOrderId}
        initialRevenueSource={quoteSource}
        initialSalespersonId={salespersonId}
        roundToRupee={roundToRupee}
        canOverrideDiscount={can(ctx, "billing", "discount_override")}
      />
    </>
  );
}
