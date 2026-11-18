"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";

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
 * Replaces a package's session plan (TrueAtoms "Configure session": name, gap days, services) and
 * keeps total_sessions in step. Packages already sold keep the plan they were sold with.
 */
export async function savePackagePlan(packageId: string, raw: z.infer<typeof sessions>): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "catalog", "edit")) return { error: "You don't have permission to edit the catalog." };
  const parsed = sessions.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the sessions." };
  const id = uuid.parse(packageId);
  const supabase = await createClient();

  const { error: delError } = await supabase.from("package_session_templates").delete().eq("package_id", id);
  if (delError) return { error: "Couldn't update the session plan." };
  const { data: inserted, error } = await supabase
    .from("package_session_templates")
    .insert(parsed.data.map((s, i) => ({ package_id: id, seq: i + 1, name: s.name, gap_days: i === 0 ? 0 : s.gapDays })))
    .select("id, seq");
  if (error || !inserted) return { error: "Couldn't save the sessions." };
  const links = parsed.data.flatMap((s, i) => {
    const t = inserted.find((x) => x.seq === i + 1);
    return t ? [...new Set(s.serviceIds)].map((service_id) => ({ template_id: t.id, service_id })) : [];
  });
  if (links.length) {
    const { error: linkError } = await supabase.from("package_session_template_services").insert(links);
    if (linkError) return { error: "Sessions saved, but their services couldn't be linked." };
  }
  await supabase.from("packages").update({ total_sessions: parsed.data.length }).eq("id", id);
  revalidatePath("/catalog");
  revalidatePath(`/catalog/packages/${id}`);
  return {};
}
