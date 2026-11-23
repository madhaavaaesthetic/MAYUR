import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Card, CardHeader } from "@/components/ui/card";
import { MarkAllRead } from "@/components/portal/widgets";
import { requirePatient } from "@/lib/portal";

export const metadata: Metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  const me = await requirePatient();
  const { data } = await me.supabase.from("patient_notifications").select("id, title, body, link, created_at, read_at").eq("patient_id", me.patientId).order("created_at", { ascending: false }).limit(100);
  const unread = (data ?? []).some((n) => !n.read_at);
  return (
    <Card>
      <CardHeader eyebrow="Updates" title="Notifications" actions={unread ? <MarkAllRead /> : undefined} />
      {(data ?? []).length ? (
        <ul className="divide-y divide-border">
          {(data ?? []).map((n) => (
            <li key={n.id}>
              <Link href={n.link ?? "/p"} className="flex gap-3 px-5 py-3 text-sm hover:bg-shell">
                <span className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent" : "bg-primary"}`} aria-hidden />
                <span className="min-w-0">
                  <span className={n.read_at ? "block" : "block font-semibold"}>{n.title}</span>
                  {n.body && <span className="block text-xs text-text-muted">{n.body}</span>}
                  <span className="block text-[11px] text-text-muted">{new Date(n.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 pb-5 text-sm text-text-muted">Nothing yet. Booking confirmations, new bills and order updates will appear here.</p>
      )}
    </Card>
  );
}
