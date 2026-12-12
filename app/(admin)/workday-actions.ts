"use server";

import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { sopError } from "@/config/sop";
import { createClient } from "@/lib/supabase/server";

const input = z.object({
  branchId: z.string().uuid(),
  kind: z.enum(["opening", "closing"]),
  templateIds: z.array(z.string().uuid()).min(1).max(30),
});

/** "Done" on a start-of-day checklist card: ticks the lines this person is responsible for. */
export async function tickMyChecklist(raw: z.infer<typeof input>): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "operations", "create")) return { error: "You can't update the clinic checklist." };
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { error: "Choose the checklist items you finished." };
  const v = parsed.data;
  const supabase = await createClient();
  for (const templateId of v.templateIds) {
    const { error } = await supabase.rpc("tick_checklist_item", { p_branch: v.branchId, p_kind: v.kind, p_template: templateId, p_done: true, p_note: "" });
    if (error) return { error: sopError(error, "Couldn't tick the checklist.") };
  }
  return {};
}
