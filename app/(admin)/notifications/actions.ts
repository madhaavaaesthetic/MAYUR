"use server";

import { requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";

export type NotificationItem = { id: string; title: string; body: string | null; link: string | null; createdAt: string; read: boolean };

/** Latest notifications the signed-in staff member can see (RLS: their branches), with their own read state. */
export async function loadNotifications(limit = 20): Promise<{ items: NotificationItem[]; unread: number }> {
  const ctx = await requireStaff();
  const supabase = await createClient();
  const [{ data: rows }, { data: reads }] = await Promise.all([
    supabase.from("notifications").select("id, title, body, link, created_at").order("created_at", { ascending: false }).limit(limit),
    supabase.from("notification_reads").select("notification_id").eq("staff_id", ctx.staff.id),
  ]);
  const readIds = new Set((reads ?? []).map((r) => r.notification_id));
  const items = (rows ?? []).map((n) => ({ id: n.id, title: n.title, body: n.body, link: n.link, createdAt: n.created_at, read: readIds.has(n.id) }));
  return { items, unread: items.filter((i) => !i.read).length };
}

export async function markNotificationsRead(ids: string[]) {
  const ctx = await requireStaff();
  const clean = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 100);
  if (!clean.length) return;
  const supabase = await createClient();
  await supabase.from("notification_reads").upsert(
    clean.map((notification_id) => ({ notification_id, staff_id: ctx.staff.id })),
    { onConflict: "notification_id,staff_id", ignoreDuplicates: true },
  );
}
