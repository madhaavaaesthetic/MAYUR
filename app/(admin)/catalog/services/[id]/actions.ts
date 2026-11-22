"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";

const input = z.object({
  equipmentKind: z.string().trim().toLowerCase().max(40),
  preparation: z.string().trim().max(3000),
  aftercare: z.string().trim().max(3000),
  protocol: z.string().trim().max(8000),
  portalBookable: z.boolean(),
});

/** Centrally approved clinical content for a service (SOP: protocols are approved by the Medical Director, not changed at branches). */
export async function saveServiceSop(serviceId: string, raw: z.infer<typeof input>): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "catalog", "edit")) return { error: "Only the Medical Director / Super Admin can change clinical protocols." };
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { error: "Check the fields." };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase
    .from("services")
    .update({ equipment_kind: v.equipmentKind || null, preparation: v.preparation || null, aftercare: v.aftercare || null, protocol: v.protocol || null, portal_bookable: v.portalBookable })
    .eq("id", z.string().uuid().parse(serviceId));
  if (error) return { error: "Couldn't save." };
  revalidatePath(`/catalog/services/${serviceId}`);
  return {};
}
