"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type State = "connecting" | "live" | "offline";

/**
 * Keeps every admin screen current: Supabase Realtime pushes appointment/patient changes
 * (RLS-filtered per user) and we re-render the current route from the server.
 * Bursts are coalesced; hidden tabs catch up when they become visible again.
 */
export function LiveRefresh({ branchId }: { branchId: string | null }) {
  const router = useRouter();
  const [state, setState] = useState<State>("connecting");

  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let missed = false;

    const refresh = () => {
      if (document.visibilityState !== "visible") {
        missed = true;
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 700);
    };

    const branchFilter = branchId ? { filter: `branch_id=eq.${branchId}` } : {};
    const channel = supabase
      .channel(`mayur-live-${branchId ?? "all"}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "appointments", ...branchFilter }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "patients" }, refresh)
      // A task sent to this person (RLS shows only theirs and their branch's) pops up without a reload.
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "care_tasks" }, refresh)
      // Invoices change when a payment lands (cash at the desk or Razorpay's webhook).
      .on("postgres_changes", { event: "*", schema: "public", table: "invoices", ...branchFilter }, refresh)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setState("live");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setState("offline");
      });

    const onVisible = () => {
      if (document.visibilityState === "visible" && missed) {
        missed = false;
        router.refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [branchId, router]);

  const label = state === "live" ? "Live: updates appear automatically" : state === "offline" ? "Offline: reload the page to reconnect" : "Connecting…";
  return (
    <span className="hidden items-center gap-1.5 text-xs font-semibold text-text-muted md:inline-flex" title={label} role="status" aria-live="polite">
      <span
        className={cn(
          "size-2 rounded-full",
          state === "live" ? "bg-status-completed shadow-[0_0_0_3px_rgb(22_163_74/0.18)]" : state === "offline" ? "bg-status-no-show" : "bg-status-scheduled",
        )}
        aria-hidden
      />
      {state === "live" ? "Live" : state === "offline" ? "Offline" : "…"}
    </span>
  );
}
