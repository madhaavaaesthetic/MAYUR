"use server";

import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { uuidv7 } from "@/lib/utils";

const uuid = z.string().uuid();
const sessions = z
  .array(
    z.object({
      name: z.string().trim().min(1, "Every session needs a name").max(80),
      gapDays: z.number().int().min(0).max(365),
      serviceIds: z.array(uuid).max(20),
    }),
  )
  .min(1, "A package needs at least one session")
  .max(100);

/**
 * Saves a package's session plan (TrueAtoms "Configure session": name, gap days, services) and keeps
 * total_sessions in step. Packages already sold keep the plan they were sold with.
 *
 * Saved in place rather than delete-and-recreate, so a failure half-way (or two quick auto-saves) can never
 * leave the package without sessions: sessions are upserted on (package, seq), then extra sessions are
 * removed, then each session's services are brought in line.
 */
export async function savePackagePlan(packageId: string, raw: z.infer<typeof sessions>): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "catalog", "edit")) return { error: "You don't have permission to edit the catalog." };
  const parsed = sessions.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the sessions." };
  const id = uuid.safeParse(packageId);
  if (!id.success) return { error: "Package not found." };
  const supabase = await createClient();
  const plan = parsed.data;

  const { data: current, error: readError } = await supabase.from("package_session_templates").select("id, seq").eq("package_id", id.data);
  if (readError) return { error: "Couldn't read the session plan." };
  const idBySeq = new Map((current ?? []).map((t) => [t.seq, t.id]));
  const rows = plan.map((s, i) => ({ id: idBySeq.get(i + 1) ?? uuidv7(), package_id: id.data, seq: i + 1, name: s.name, gap_days: i === 0 ? 0 : s.gapDays }));

  const { error: upsertError } = await supabase.from("package_session_templates").upsert(rows, { onConflict: "package_id,seq" });
  if (upsertError) return { error: "Couldn't save the sessions." };
  const extra = (current ?? []).filter((t) => t.seq > plan.length).map((t) => t.id);
  if (extra.length) {
    const { error } = await supabase.from("package_session_templates").delete().in("id", extra);
    if (error) return { error: "Couldn't remove the sessions taken out of the plan." };
  }

  const templateIds = rows.map((r) => r.id);
  const { data: existingLinks, error: linkReadError } = await supabase.from("package_session_template_services").select("template_id, service_id").in("template_id", templateIds);
  if (linkReadError) return { error: "Couldn't read the session services." };
  const want = new Set(rows.flatMap((r, i) => [...new Set(plan[i]!.serviceIds)].map((sid) => `${r.id}|${sid}`)));
  const have = new Set((existingLinks ?? []).map((l) => `${l.template_id}|${l.service_id}`));
  const add = [...want].filter((k) => !have.has(k)).map((k) => ({ template_id: k.split("|")[0]!, service_id: k.split("|")[1]! }));
  const drop = (existingLinks ?? []).filter((l) => !want.has(`${l.template_id}|${l.service_id}`));
  if (add.length) {
    const { error } = await supabase.from("package_session_template_services").insert(add);
    if (error) return { error: "Sessions saved, but their services couldn't be linked." };
  }
  for (const l of drop) {
    const { error } = await supabase.from("package_session_template_services").delete().eq("template_id", l.template_id).eq("service_id", l.service_id);
    if (error) return { error: "Sessions saved, but a removed service couldn't be unlinked." };
  }

  const { error: totalError } = await supabase.from("packages").update({ total_sessions: plan.length }).eq("id", id.data);
  if (totalError) return { error: "Sessions saved, but the package's session count couldn't be updated." };
  return {};
}
