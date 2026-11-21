"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sopError } from "@/config/sop";
import { ENQUIRY_SOURCES, ENQUIRY_STATUSES } from "@/config/enquiries";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { normalizeIndianPhone } from "@/lib/utils";

const uuid = z.string().uuid();
type Result = { error?: string; id?: string };
const done = (id?: string): Result => {
  revalidatePath("/enquiries");
  if (id) revalidatePath(`/enquiries/${id}`);
  return { id };
};

const sourceKeys = Object.keys(ENQUIRY_SOURCES) as [keyof typeof ENQUIRY_SOURCES, ...(keyof typeof ENQUIRY_SOURCES)[]];
const statusKeys = ENQUIRY_STATUSES.map((s) => s.key) as [string, ...string[]];
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();

const enquiryInput = z.object({
  branchId: uuid,
  name: z.string().trim().min(2, "Enter the person's name.").max(120),
  phone: z.string().trim().max(20),
  email: z.string().trim().max(120).email("Check the email address.").or(z.literal("")),
  source: z.enum(sourceKeys, { message: "Choose where the enquiry came from." }),
  interest: z.string().trim().min(3, "Note what they are asking about.").max(1000),
  serviceIds: z.array(uuid).max(20),
  counsellorId: uuid.nullable(),
  nextFollowUp: date,
  notes: z.string().trim().max(2000),
  patientId: uuid.nullable().optional(),
  consultationId: uuid.nullable().optional(),
});
export type EnquiryInput = z.infer<typeof enquiryInput>;

/** SOP 6.2: receive → understand the requirement → record details → plan the follow-up. */
export async function createEnquiry(raw: EnquiryInput): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "enquiries", "create")) return { error: "You can't record enquiries." };
  const parsed = enquiryInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the enquiry." };
  const v = parsed.data;
  const phone = v.phone ? normalizeIndianPhone(v.phone) : null;
  if (v.phone && !phone) return { error: "Enter a valid 10-digit mobile number." };
  if (!phone && !v.email && !v.patientId) return { error: "Record a phone number or email so the team can follow up." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("enquiries")
    .insert({
      business_id: ctx.staff.businessId,
      branch_id: v.branchId,
      name: v.name,
      phone,
      email: v.email || null,
      source: v.source,
      interest: v.interest,
      service_ids: v.serviceIds,
      counsellor_id: v.counsellorId,
      next_follow_up: v.nextFollowUp,
      notes: v.notes || null,
      patient_id: v.patientId ?? null,
      consultation_id: v.consultationId ?? null,
      created_by: ctx.staff.id,
    })
    .select("id")
    .single();
  if (error || !data) return { error: sopError(error, "Couldn't save the enquiry.") };
  return done(data.id);
}

const updateInput = z.object({
  status: z.enum(statusKeys),
  lostReason: z.string().trim().max(300),
  counsellorId: uuid.nullable(),
  nextFollowUp: date,
  interest: z.string().trim().min(3, "Note what they are asking about.").max(1000),
  notes: z.string().trim().max(2000),
});

export async function updateEnquiry(id: string, raw: z.infer<typeof updateInput>): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "enquiries", "edit")) return { error: "You can't change enquiries." };
  const parsed = updateInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the details." };
  const v = parsed.data;
  if (v.status === "lost" && !v.lostReason) return { error: "Choose why the enquiry was lost." };
  const open = v.status !== "won" && v.status !== "lost";
  if (open && !v.nextFollowUp) return { error: "Set the next follow-up date (SOP: every open enquiry has a follow-up)." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("enquiries")
    .update({
      status: v.status,
      lost_reason: v.status === "lost" ? v.lostReason : null,
      counsellor_id: v.counsellorId,
      next_follow_up: open ? v.nextFollowUp : null,
      interest: v.interest,
      notes: v.notes || null,
    })
    .eq("id", uuid.parse(id));
  return error ? { error: sopError(error, "Couldn't update the enquiry.") } : done(id);
}

export async function logActivity(id: string, kind: string, text: string, nextFollowUp: string | null): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "enquiries", "edit")) return { error: "You can't update enquiries." };
  if (!["note", "call", "visit", "message"].includes(kind)) return { error: "Choose what happened." };
  if (text.trim().length < 3) return { error: "Write what was discussed." };
  const supabase = await createClient();
  const { error } = await supabase.from("enquiry_activities").insert({ enquiry_id: uuid.parse(id), kind, text: text.trim().slice(0, 2000), by_staff_id: ctx.staff.id });
  if (error) return { error: sopError(error, "Couldn't save the note.") };
  // A call to a new lead moves it on; a new follow-up date replaces the old one.
  const patch: { next_follow_up?: string; status?: string } = {};
  if (nextFollowUp && date.safeParse(nextFollowUp).success) patch.next_follow_up = nextFollowUp;
  const { data: e } = await supabase.from("enquiries").select("status").eq("id", id).single();
  if (e?.status === "new" && kind !== "note") patch.status = "contacted";
  if (Object.keys(patch).length) await supabase.from("enquiries").update(patch).eq("id", id);
  return done(id);
}

export async function linkPatient(id: string, patientId: string): Promise<Result> {
  const ctx = await requireStaff();
  if (!can(ctx, "enquiries", "edit")) return { error: "You can't change enquiries." };
  const supabase = await createClient();
  const { error } = await supabase.from("enquiries").update({ patient_id: uuid.parse(patientId) }).eq("id", uuid.parse(id));
  return error ? { error: sopError(error, "Couldn't link the patient.") } : done(id);
}

// ───────────── Quotations ─────────────

const quoteItem = z.object({
  kind: z.enum(["service", "package", "product", "other"]),
  ref_id: uuid.nullable(),
  description: z.string().trim().min(1, "Every line needs a description.").max(200),
  sessions: z.number().int().min(1).max(100).nullable(),
  qty: z.number().positive("Quantity must be above zero.").max(1000),
  rate_paise: z.number().int().min(0).max(1_000_000_000),
  discount_pct: z.number().min(0).max(100, "Discount must be 0–100%."),
});
const quoteInput = z.object({
  branchId: uuid,
  enquiryId: uuid.nullable(),
  patientId: uuid.nullable(),
  title: z.string().trim().min(3, "Give the quotation a title (e.g. the treatment plan).").max(160),
  validTill: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Set the valid-till date."),
  notes: z.string().trim().max(2000),
  items: z.array(quoteItem).min(1, "Add at least one line.").max(60),
});
export type QuoteInput = z.infer<typeof quoteInput>;

/** quotationId null → new number; newVersion → copy as v+1 (the old one is superseded). */
export async function saveQuotation(quotationId: string | null, newVersion: boolean, raw: QuoteInput): Promise<Result> {
  await requireStaff();
  const parsed = quoteInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the quotation." };
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_quotation", {
    p_quotation: quotationId ? uuid.parse(quotationId) : (null as unknown as string),
    p_new_version: newVersion,
    p: { branch_id: v.branchId, enquiry_id: v.enquiryId, patient_id: v.patientId, title: v.title, valid_till: v.validTill, notes: v.notes, items: v.items },
  });
  if (error || !data) return { error: sopError(error, "Couldn't save the quotation.") };
  revalidatePath("/enquiries");
  if (v.enquiryId) revalidatePath(`/enquiries/${v.enquiryId}`);
  return { id: data };
}

export async function setQuotationStatus(id: string, status: "sent" | "accepted" | "rejected" | "draft"): Promise<Result> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_quotation_status", { p_quotation: uuid.parse(id), p_status: status, p_invoice: null as unknown as string });
  if (error) return { error: sopError(error, "Couldn't update the quotation.") };
  revalidatePath(`/enquiries/quotations/${id}`);
  revalidatePath("/enquiries");
  return { id };
}
