"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { TASK_KINDS, TASK_ROLES } from "@/config/tasks";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { once } from "@/lib/once";

const uuid = z.string().uuid();

function friendly(error: { message: string; code?: string } | null, fallback: string) {
  if (!error) return fallback;
  if (/violates check constraint/.test(error.message)) return fallback;
  if (["23514", "42501", "P0001"].includes(error.code ?? "")) return error.message;
  return fallback;
}

const kv = z.object({ label: z.string().trim().min(1).max(60), value: z.string().trim().max(120) });

const createInput = z
  .object({
    branchId: uuid,
    patientId: uuid.nullable(),
    kind: z.enum(Object.keys(TASK_KINDS) as [keyof typeof TASK_KINDS, ...(keyof typeof TASK_KINDS)[]]),
    title: z.string().trim().min(2, "Give the task a title").max(140),
    instructions: z.string().trim().max(2000),
    steps: z.array(z.string().trim().min(1).max(160)).max(30),
    parameters: z.array(kv).max(20),
    priority: z.enum(["normal", "urgent"]),
    dueAt: z.string().datetime({ offset: true }).nullable(),
    assignedStaffId: uuid.nullable(),
    assignedRole: z.enum(Object.keys(TASK_ROLES) as [string, ...string[]]).nullable(),
    appointmentId: uuid.nullable(),
    consultationId: uuid.nullable(),
    prescriptionId: uuid.nullable(),
    packageSessionId: uuid.nullable(),
  })
  .refine((v) => v.assignedStaffId || v.assignedRole, { message: "Choose who should do this" });
export type CreateTaskInput = z.infer<typeof createInput>;

/** Creates the task once, even if the request arrives twice. */
export async function createTask(raw: CreateTaskInput & { submitKey?: string }): Promise<{ error?: string; id?: string }> {
  const { submitKey, ...input } = raw;
  return once("task.create", submitKey, input, () => saveTask(input as CreateTaskInput));
}

async function saveTask(raw: CreateTaskInput): Promise<{ error?: string; id?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "tasks", "create")) return { error: "You can't assign tasks." };
  const parsed = createInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the task." };
  const v = parsed.data;
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_care_task", {
    p: {
      branch_id: v.branchId,
      patient_id: v.patientId,
      kind: v.kind,
      title: v.title,
      instructions: v.instructions,
      details: { steps: v.steps, parameters: v.parameters },
      priority: v.priority,
      due_at: v.dueAt,
      assigned_staff_id: v.assignedStaffId,
      assigned_role: v.assignedStaffId ? null : v.assignedRole,
      appointment_id: v.appointmentId,
      consultation_id: v.consultationId,
      prescription_id: v.prescriptionId,
      package_session_id: v.packageSessionId,
    },
  });
  if (error || !id) return { error: friendly(error, "Couldn't create the task.") };
  revalidatePath("/tasks");
  if (v.appointmentId) revalidatePath(`/appointments/${v.appointmentId}`);
  if (v.patientId) revalidatePath(`/patients/${v.patientId}`);
  return { id };
}

export async function startTask(taskId: string): Promise<{ error?: string }> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("start_care_task", { p_task: uuid.parse(taskId) });
  if (error) return { error: friendly(error, "Couldn't start the task.") };
  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks");
  return {};
}

const reportInput = z.object({
  notes: z.string().trim().max(4000),
  stepsDone: z.array(z.string().trim().max(160)).max(30),
  parameters: z.array(kv).max(20),
  consumables: z.string().trim().max(1000),
  bodyPartIds: z.array(uuid).max(60),
  outcome: z.string().trim().max(120),
  complications: z.string().trim().max(1000),
});

export async function completeTask(taskId: string, raw: z.infer<typeof reportInput>): Promise<{ error?: string }> {
  await requireStaff();
  const parsed = reportInput.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the report." };
  const r = parsed.data;
  if (!r.notes && !r.stepsDone.length && !r.outcome) return { error: "Write what you did (notes, steps or outcome)." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("complete_care_task", {
    p_task: uuid.parse(taskId),
    p_report: {
      notes: r.notes,
      steps_done: r.stepsDone,
      parameters: r.parameters,
      consumables: r.consumables,
      body_part_ids: r.bodyPartIds,
      outcome: r.outcome,
      complications: r.complications,
    },
  });
  if (error) return { error: friendly(error, "Couldn't save the report.") };
  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks");
  return {};
}

export async function cancelTask(taskId: string, reason: string): Promise<{ error?: string }> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_care_task", { p_task: uuid.parse(taskId), p_reason: reason.trim().slice(0, 300) });
  if (error) return { error: friendly(error, "Couldn't cancel the task.") };
  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks");
  return {};
}

export async function reassignTask(taskId: string, staffId: string | null, role: string | null): Promise<{ error?: string }> {
  await requireStaff();
  const supabase = await createClient();
  const { error } = await supabase.rpc("reassign_care_task", {
    p_task: uuid.parse(taskId),
    p_staff: staffId ? uuid.parse(staffId) : (null as unknown as string),
    p_role: role ?? (null as unknown as string),
  });
  if (error) return { error: friendly(error, "Couldn't reassign the task.") };
  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks");
  return {};
}
