"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";

const uuid = z.string().uuid();
const kv = z.object({ label: z.string().trim().min(1).max(60), value: z.string().trim().max(120) });
const mark = z.object({
  id: z.string().max(20),
  tool: z.enum(["pen", "arrow", "circle", "text", "pin"]),
  points: z.array(z.number().min(0).max(1)).min(2).max(4000),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  label: z.string().max(60).optional(),
  itemId: z.string().max(40).optional(),
});

const planInput = z.object({
  planId: uuid.nullable(),
  patientId: uuid,
  branchId: uuid,
  consultationId: uuid.nullable(),
  title: z.string().trim().min(1).max(120),
  status: z.enum(["draft", "proposed", "accepted", "declined", "completed"]),
  photoId: uuid.nullable(),
  baseDiagram: z.enum(["face_front", "face_left", "face_right", "scalp_top", "body_front", "body_back"]),
  markup: z.array(mark).max(300),
  notes: z.string().trim().max(2000),
  items: z
    .array(
      z.object({
        key: z.string().max(40),
        kind: z.enum(["service", "package", "product", "other"]),
        refId: uuid.nullable(),
        description: z.string().trim().min(1, "Every procedure needs a name").max(160),
        params: z.array(kv).max(20),
        bodyPartIds: z.array(uuid).max(60),
        sessions: z.number().int().min(1).max(100),
        pricePaise: z.number().int().min(0).max(1e11),
        notes: z.string().trim().max(500),
      }),
    )
    .max(30),
});
export type PlanInput = z.infer<typeof planInput>;

/** Saves the plan, its markup and its procedures (items are replaced as a set). Returns the plan id. */
export async function savePlan(raw: PlanInput): Promise<{ error?: string; id?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "clinical", "create")) return { error: "Only doctors can write treatment plans." };
  const parsed = planInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the plan." };
  const v = parsed.data;
  const supabase = await createClient();
  const total = v.items.reduce((s, i) => s + i.pricePaise, 0);
  const row = {
    title: v.title,
    status: v.status,
    photo_id: v.photoId,
    base_diagram: v.baseDiagram,
    markup: v.markup,
    notes: v.notes || null,
    total_paise: total,
    consultation_id: v.consultationId,
  };

  let planId = v.planId;
  if (planId) {
    const { error } = await supabase.from("treatment_plans").update(row).eq("id", planId);
    if (error) return { error: "Couldn't save the plan." };
    const { error: delError } = await supabase.from("treatment_plan_items").delete().eq("plan_id", planId);
    if (delError) return { error: "This plan is accepted or completed and its procedures can't be changed." };
  } else {
    const { data: patient } = await supabase.from("patients").select("business_id").eq("id", v.patientId).single();
    const { data, error } = await supabase
      .from("treatment_plans")
      .insert({ ...row, business_id: patient?.business_id ?? ctx.staff.businessId, branch_id: v.branchId, patient_id: v.patientId, doctor_id: ctx.staff.id, created_by: ctx.staff.id })
      .select("id")
      .single();
    if (error || !data) return { error: "Couldn't create the plan." };
    planId = data.id;
  }

  if (v.items.length) {
    const { data: inserted, error } = await supabase
      .from("treatment_plan_items")
      .insert(
        v.items.map((i, n) => ({
          plan_id: planId!,
          sort: n + 1,
          kind: i.kind,
          ref_id: i.refId,
          description: i.description,
          params: i.params,
          body_part_ids: i.bodyPartIds,
          sessions: i.sessions,
          price_paise: i.pricePaise,
          notes: i.notes || null,
        })),
      )
      .select("id, sort");
    if (error) return { error: "The plan was saved but its procedures couldn't be." };
    // Pins were linked to client-side item keys; point them at the stored item ids.
    const keyToId = new Map(v.items.map((i, n) => [i.key, inserted?.find((r) => r.sort === n + 1)?.id]));
    const relinked = v.markup.map((m) => (m.itemId && keyToId.get(m.itemId) ? { ...m, itemId: keyToId.get(m.itemId)! } : m));
    await supabase.from("treatment_plans").update({ markup: relinked }).eq("id", planId!);
  }
  revalidatePath(`/patients/${v.patientId}`);
  return { id: planId! };
}

const photoInput = z.object({
  patientId: uuid,
  branchId: uuid,
  appointmentId: uuid.nullable(),
  path: z.string().max(300),
  width: z.number().int().positive().max(20000),
  height: z.number().int().positive().max(20000),
  kind: z.enum(["before", "after", "during", "progress", "other"]),
  angle: z.enum(["front", "left", "right", "top", "back", "close_up", "other"]),
  caption: z.string().trim().max(200),
  consent: z.literal(true, { message: "Confirm the patient's photo consent first." }),
});

/** Records a photo the browser just uploaded to Storage (RLS checks the path belongs to this business/patient). */
export async function registerPhoto(raw: z.infer<typeof photoInput>): Promise<{ error?: string; id?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "photos", "create")) return { error: "You can't add photos." };
  const parsed = photoInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the photo details." };
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("photos")
    .insert({
      business_id: ctx.staff.businessId,
      branch_id: v.branchId,
      patient_id: v.patientId,
      appointment_id: v.appointmentId,
      file_path: v.path,
      width: v.width,
      height: v.height,
      kind: v.kind,
      angle: v.angle,
      caption: v.caption || null,
      consent_confirmed: true,
      created_by: ctx.staff.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    // Refused (e.g. by the photo-consent gate): remove the file the browser just uploaded so no unconsented image stays in Storage.
    await supabase.storage.from("clinical-photos").remove([v.path]);
    return { error: error?.code === "23514" && /photo consent/.test(error.message) ? error.message : "Couldn't save the photo." };
  }
  revalidatePath(`/patients/${v.patientId}`);
  return { id: data.id };
}

/** Short-lived links for displaying private photos (Storage RLS decides who may sign them). */
export async function signPhotos(paths: string[]): Promise<Record<string, string>> {
  await requireStaff();
  const clean = paths.filter((p) => /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[\w.-]+$/i.test(p)).slice(0, 100);
  if (!clean.length) return {};
  const supabase = await createClient();
  const { data } = await supabase.storage.from("clinical-photos").createSignedUrls(clean, 60 * 60);
  return Object.fromEntries((data ?? []).flatMap((d) => (d.signedUrl && d.path ? [[d.path, d.signedUrl] as const] : [])));
}
