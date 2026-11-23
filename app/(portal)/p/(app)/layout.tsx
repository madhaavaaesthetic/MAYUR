import type { Metadata, Viewport } from "next";
import Link from "@/components/ui/link";
import { Bell } from "lucide-react";
import { BottomNav, ProfileSwitcher, PwaSupport } from "@/components/portal/widgets";
import { portalSettings, requirePatient } from "@/lib/portal";
import { MadhaavLogo } from "@/components/brand/madhaav";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { default: "Madhaav Aesthetic", template: "%s · Madhaav Aesthetic" },
  manifest: "/p/manifest.webmanifest",
  icons: { icon: "/p/icon-192.png", apple: "/p/icon-192.png" },
  appleWebApp: { capable: true, title: "Madhaav", statusBarStyle: "default" },
};
export const viewport: Viewport = { themeColor: "#c8321f" };

/** Patient portal shell: header (family switcher, notifications), bottom navigation, PWA install. */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const me = await requirePatient();
  const [{ count }, settings] = await Promise.all([
    me.supabase.from("patient_notifications").select("id", { count: "exact", head: true }).eq("patient_id", me.patientId).is("read_at", null),
    portalSettings(me.patient.business_id),
  ]);
  return (
    <div className="theme-madhaav min-h-screen bg-shell pb-20 text-text">
      <header className="sticky top-0 z-10 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-2.5">
          <Link href="/p" aria-label="Home">
            <MadhaavLogo priority className="w-28" />
          </Link>
          <div className="flex items-center gap-3">
            <PwaSupport />
            <ProfileSwitcher profiles={me.profiles} active={me.patientId} />
            <Link href="/p/notifications" className="relative p-1 text-text-muted hover:text-text" aria-label={`Notifications${count ? `, ${count} unread` : ""}`}>
              <Bell className="size-5" aria-hidden />
              {!!count && <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-destructive px-1 text-center text-[10px] font-semibold leading-4 text-white">{count > 9 ? "9+" : count}</span>}
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto flex max-w-2xl flex-col gap-5 px-4 py-5">{children}</main>
      <BottomNav shop={settings.shopEnabled} />
    </div>
  );
}
