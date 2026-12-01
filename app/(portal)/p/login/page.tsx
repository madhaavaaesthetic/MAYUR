import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { PortalLoginForm } from "./login-form";
import { pendingCode } from "./pending";
import { MadhaavLogo, PoweredByMayur } from "@/components/brand/madhaav";

export const metadata: Metadata = {
  title: "Sign in",
  manifest: "/p/manifest.webmanifest",
  icons: { icon: "/p/icon-192.png", apple: "/p/icon-192.png" },
};
export const viewport = { themeColor: "#c8321f" };
export const dynamic = "force-dynamic";

export default async function PortalLoginPage() {
  // A code already sent (page reloaded after "Send code"): open at the code step. Only the masked number is sent to the browser.
  const pending = await pendingCode();
  const initial = pending
    ? { step: "code" as const, channel: "SMS" as const, masked: pending.masked, notice: "A code was sent to this number. Enter it below, or tap Resend." }
    : undefined;
  return (
    <main className="theme-madhaav flex min-h-screen flex-col items-center justify-center bg-shell px-4 py-10 text-text">
      <div className="w-full max-w-sm">
        <MadhaavLogo priority className="mx-auto mb-8 w-52" />
        <div className="rounded-[var(--radius-card)] border border-border bg-surface p-6 shadow-[var(--shadow-card)] sm:p-7">
          <p className="eyebrow">Patient portal</p>
          <h1 className="mt-1 font-display text-2xl text-text">See your record</h1>
          <p className="mb-6 mt-1 text-sm text-text-muted">Your visits, bills and reports. We&apos;ll send a one-time code to your registered mobile.</p>
          <PortalLoginForm initial={initial} />
        </div>
        <p className="mt-5 text-center text-sm text-text-muted">
          New to Madhaav Aesthetic?{" "}
          <Link href="/p/join" className="font-semibold text-primary hover:underline">
            Create your account
          </Link>
        </p>
        <p className="mt-3 text-center text-xs text-text-muted">
          Clinic staff? <Link href="/login" className="font-semibold text-primary hover:underline">Staff sign in</Link>
        </p>
        <PoweredByMayur className="mt-8 justify-center" />
      </div>
    </main>
  );
}
