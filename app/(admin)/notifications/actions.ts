"use server";

import { requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";

export type NotificationItem = { id: string; title: string; body: string | null; link: string | null; createdAt: string; read: boolean };

/**
 * Latest notifications for the signed-in staff member: branch-wide ones (website bookings…, RLS: their
 * branches) plus personal ones (tasks assigned to them / their role, task reports). Personal ids are
 * prefixed "s:" so marking read goes to the right table.
 */
export async function loadNotifications(limit = 20): Promise<{ items: NotificationItem[]; unread: number }> {
  const ctx = await requireStaff();
  const supabase = await createClient();
  const [{ data: rows }, { data: reads }, { data: personal }] = await Promise.all([
    supabase.from("notifications").select("id, title, body, link, created_at").order("created_at", { ascending: false }).limit(limit),
    supabase.from("notification_reads").select("notification_id").eq("staff_id", ctx.staff.id),
    supabase.from("staff_notifications").select("id, title, body, link, created_at, read_at").order("created_at", { ascending: false }).limit(limit),
  ]);
  const readIds = new Set((reads ?? []).map((r) => r.notification_id));
  const items = [
    ...(rows ?? []).map((n) => ({ id: n.id, title: n.title, body: n.body, link: n.link, createdAt: n.created_at, read: readIds.has(n.id) })),
    ...(personal ?? []).map((n) => ({ id: `s:${n.id}`, title: n.title, body: n.body, link: n.link, createdAt: n.created_at, read: !!n.read_at })),
  ]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
  return { items, unread: items.filter((i) => !i.read).length };
}

export async function markNotificationsRead(ids: string[]) {
  const ctx = await requireStaff();
  const supabase = await createClient();
  const personal = ids.filter((id) => /^s:[0-9a-f-]{36}$/i.test(id)).map((id) => id.slice(2)).slice(0, 100);
  if (personal.length) await supabase.from("staff_notifications").update({ read_at: new Date().toISOString() }).in("id", personal).is("read_at", null);
  const clean = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 100);
  if (!clean.length) return;
  await supabase.from("notification_reads").upsert(
    clean.map((notification_id) => ({ notification_id, staff_id: ctx.staff.id })),
    { onConflict: "notification_id,staff_id", ignoreDuplicates: true },
  );
}
