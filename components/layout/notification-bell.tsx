"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, ClipboardList, Globe, X } from "lucide-react";
import { loadNotifications, markNotificationsRead, type NotificationItem } from "@/app/(admin)/notifications/actions";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";

const ago = (iso: string) => {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
};

export function NotificationBell() {
  const router = useRouter();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<NotificationItem | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const unread = items.filter((i) => !i.read).length;

  const refresh = useCallback(async () => {
    try {
      setItems((await loadNotifications()).items);
    } catch {
      /* signed out or offline: keep what we have */
    }
  }, []);

  // Initial load + live inserts (RLS limits them to this person's branches).
  useEffect(() => {
    void refresh();
    const supabase = createClient();
    const channel = supabase
      .channel("mayur-notifications")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, (payload) => {
        const n = payload.new as { id: string; title: string; body: string | null; link: string | null; created_at: string };
        // Rows this person may not read arrive with an empty record (and an "Unauthorized" error): skip them.
        if (!n?.id || !n.title || (payload as { errors?: unknown[] | null }).errors?.length) return;
        const item: NotificationItem = { id: n.id, title: n.title, body: n.body, link: n.link, createdAt: n.created_at, read: false };
        setItems((prev) => (prev.some((p) => p.id === item.id) ? prev : [item, ...prev].slice(0, 30)));
        setToast(item);
      })
      // Personal: tasks for me / my role, task reports (RLS: only my own rows are delivered).
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "staff_notifications" }, (payload) => {
        const n = payload.new as { id: string; title: string; body: string | null; link: string | null; created_at: string };
        // Rows this person may not read arrive with an empty record (and an "Unauthorized" error): skip them.
        if (!n?.id || !n.title || (payload as { errors?: unknown[] | null }).errors?.length) return;
        const item: NotificationItem = { id: `s:${n.id}`, title: n.title, body: n.body, link: n.link, createdAt: n.created_at, read: false };
        setItems((prev) => (prev.some((p) => p.id === item.id) ? prev : [item, ...prev].slice(0, 30)));
        setToast(item);
      })
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [refresh]);

  // Unread count in the tab title so a background tab still signals new bookings.
  useEffect(() => {
    const base = document.title.replace(/^\(\d+\)\s*/, "");
    document.title = unread ? `(${unread}) ${base}` : base;
  }, [unread]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 12_000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !panelRef.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const markRead = (ids: string[]) => {
    if (!ids.length) return;
    setItems((prev) => prev.map((i) => (ids.includes(i.id) ? { ...i, read: true } : i)));
    void markNotificationsRead(ids);
  };

  const openItem = (item: NotificationItem) => {
    markRead([item.id]);
    setOpen(false);
    setToast(null);
    if (item.link) router.push(item.link);
  };

  return (
    <>
      <div ref={panelRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
          className="relative inline-flex size-10 items-center justify-center rounded-full text-text-muted hover:bg-blush/50 hover:text-text"
        >
          <Bell className="size-[18px]" aria-hidden />
          {unread > 0 && (
            <span className="absolute right-1 top-1 inline-flex min-w-4 items-center justify-center rounded-full bg-ember px-1 text-[10px] font-bold leading-4 text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </button>

        {open && (
          <div className="absolute right-0 top-12 z-40 w-[min(380px,calc(100vw-2rem))] overflow-hidden rounded-[var(--radius-modal)] border border-border bg-surface shadow-[var(--shadow-pop)]">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <p className="font-semibold text-text">Notifications</p>
              {unread > 0 && (
                <button type="button" onClick={() => markRead(items.filter((i) => !i.read).map((i) => i.id))} className={buttonClass("secondary", "xs")}>
                  Mark all read
                </button>
              )}
            </div>
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-text-muted">No notifications yet. Website bookings and tasks for you appear here.</p>
            ) : (
              <ul className="max-h-[420px] divide-y divide-border overflow-y-auto">
                {items.map((i) => (
                  <li key={i.id}>
                    <button type="button" onClick={() => openItem(i)} className={cn("flex w-full gap-3 px-4 py-3 text-left hover:bg-shell", !i.read && "bg-primary-tint/60")}>
                      {i.id.startsWith("s:") ? <ClipboardList className="mt-0.5 size-4 shrink-0 text-peacock" aria-hidden /> : <Globe className="mt-0.5 size-4 shrink-0 text-teal" aria-hidden />}
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-text">{i.title}</span>
                          {!i.read && <span className="size-1.5 rounded-full bg-ember" aria-label="Unread" />}
                        </span>
                        {i.body && <span className="block text-xs text-text-muted">{i.body}</span>}
                        <span className="block text-[11px] text-text-faint">{ago(i.createdAt)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* On <body>: inside the frosted top bar a fixed element is positioned against the bar, not the screen. */}
      {toast && createPortal(
        <div role="status" aria-live="polite" className="fixed bottom-5 right-5 z-50 w-[min(360px,calc(100vw-2rem))] rounded-[var(--radius-card)] bg-night p-4 text-shell shadow-[var(--shadow-pop)]">
          <div className="flex items-start gap-3">
            {toast.id.startsWith("s:") ? <ClipboardList className="mt-0.5 size-5 shrink-0 text-ember" aria-hidden /> : <Globe className="mt-0.5 size-5 shrink-0 text-ember" aria-hidden />}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{toast.title}</p>
              {toast.body && <p className="mt-0.5 text-sm text-shell/80">{toast.body}</p>}
              {toast.link && (
                <button type="button" onClick={() => openItem(toast)} className={buttonClass("secondary", "sm", "mt-2")}>
                  Open booking →
                </button>
              )}
            </div>
            <button type="button" onClick={() => setToast(null)} className="rounded-full p-1 text-shell/60 hover:text-shell" aria-label="Dismiss">
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
