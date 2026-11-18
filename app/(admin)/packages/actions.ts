"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can, requireStaff } from "@/lib/auth/staff";
import { reschedulePlan, type SessionStatus } from "@/lib/packages";
import { createClient } from "@/lib/supabase/server";

const uuid = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function friendly(error: { message: string; code?: string } | null, fallback: string) {
  if (!error) return fallback;
  if (/violates check constraint/.test(error.message)) return fallback;
  if (["23514", "42501", "P0001"].includes(error.code ?? "")) return error.message;
  return fallback;
}

async function revalidateFor(instanceId: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("package_instances").select("patient_id").eq("id", instanceId).maybeSingle();
  if (data) revalidatePath(`/patients/${data.patient_id}`);
}

/** Moves one session; later unbooked sessions keep their spacing (lib/packages reschedulePlan). */
export async function moveSession(instanceId: string, seq: number, newDate: string, reason: string): Promise<{ error?: string; moved?: number }> {
  const ctx = await requireStaff();
  if (!can(ctx, "appointments", "edit")) return { error: "You don't have permission to reschedule." };
  if (!date.safeParse(newDate).success) return { error: "Pick a date." };
  const supabase = await createClient();
  const { data: sessions } = await supabase
    .from("package_instance_sessions")
    .select("seq, planned_date, status")
    .eq("instance_id", uuid.parse(instanceId))
    .order("seq");
  let changes;
  try {
    changes = reschedulePlan(
      (sessions ?? []).map((s) => ({ seq: s.seq, plannedDate: s.planned_date, status: s.status as SessionStatus })),
      seq,
      newDate,
    );
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Can't move this session." };
  }
  if (!changes.length) return { moved: 0 };
  const { error } = await supabase.rpc("reschedule_package_sessions", {
    p_instance: instanceId,
    p_changes: changes.map((c) => ({ seq: c.seq, planned_date: c.plannedDate })),
    p_reason: reason.trim().slice(0, 300),
  });
  if (error) return { error: friendly(error, "Couldn't move the session.") };
  await revalidateFor(instanceId);
  return { moved: changes.length };
}

export async function completeSession(sessionId: string, note: string): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, "appointments", "edit")) return { error: "You don't have permission to do this." };
  const supabase = await createClient();
  const { data: s } = await supabase.from("package_instance_sessions").select("instance_id").eq("id", uuid.parse(sessionId)).maybeSingle();
  const { error } = await supabase.rpc("complete_package_session", { p_session: sessionId, p_note: note.trim().slice(0, 300) });
  if (error) return { error: friendly(error, "Couldn't mark the session done.") };
  if (s) await revalidateFor(s.instance_id);
  return {};
}

export async function setPackageStatus(instanceId: string, status: "paused" | "active" | "discontinued", reason: string): Promise<{ error?: string }> {
  const ctx = await requireStaff();
  if (!can(ctx, status === "discontinued" ? "billing" : "appointments", status === "discontinued" ? "approve" : "edit")) {
    return { error: status === "discontinued" ? "Only a manager can discontinue a package." : "You don't have permission to do this." };
  }
  if (!reason.trim()) return { error: "Give a reason." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_package_status", { p_instance: uuid.parse(instanceId), p_status: status, p_reason: reason.trim().slice(0, 300) });
  if (error) return { error: friendly(error, "Couldn't update the package.") };
  await revalidateFor(instanceId);
  return {};
}
