import "server-only";
import { defaultSteps, planSessions, type PlanStep } from "@/lib/packages";
import { createClient } from "@/lib/supabase/server";

/**
 * Starts every package sold on an invoice: sessions are planned from the package's session plan
 * (gap days) beginning on `startDate`. Safe to call again — activate_package is idempotent per line.
 * Returns how many packages were started and any per-line error messages.
 */
export async function activateInvoicePackages(invoiceId: string, startDate: string) {
  const supabase = await createClient();
  const { data: lines } = await supabase.from("invoice_items").select("id, ref_id, qty").eq("invoice_id", invoiceId).eq("kind", "package");
  const errors: string[] = [];
  let started = 0;
  for (const line of lines ?? []) {
    if (!line.ref_id) continue;
    const [{ data: pkg }, { data: templates }] = await Promise.all([
      supabase.from("packages").select("name, total_sessions").eq("id", line.ref_id).maybeSingle(),
      supabase
        .from("package_session_templates")
        .select("seq, name, gap_days, package_session_template_services(service_id)")
        .eq("package_id", line.ref_id)
        .order("seq"),
    ]);
    if (!pkg) continue;

    const steps: (PlanStep & { serviceIds: string[] })[] =
      templates && templates.length === pkg.total_sessions
        ? templates.map((t) => ({
            seq: t.seq,
            name: t.name,
            gapDays: t.gap_days,
            serviceIds: ((t.package_session_template_services ?? []) as { service_id: string }[]).map((s) => s.service_id),
          }))
        : defaultSteps(pkg.total_sessions).map((s) => ({ ...s, serviceIds: [] }));

    // Buying 2 of the same package runs the plan twice, back to back.
    const copies = Math.max(1, Math.round(Number(line.qty)));
    const sessions: { seq: number; name: string; planned_date: string; service_ids: string[] }[] = [];
    let start = startDate;
    for (let c = 0; c < copies; c++) {
      const planned = planSessions(start, steps);
      planned.forEach((p, i) =>
        sessions.push({ seq: sessions.length + 1, name: copies > 1 ? `${p.name} (${c + 1})` : p.name, planned_date: p.plannedDate, service_ids: steps[i]!.serviceIds }),
      );
      start = planned.at(-1)!.plannedDate;
    }

    const { error } = await supabase.rpc("activate_package", { p_invoice_item: line.id, p_start: startDate, p_sessions: sessions });
    if (error) errors.push(`${pkg.name}: ${error.message}`);
    else started++;
  }
  return { started, errors };
}
