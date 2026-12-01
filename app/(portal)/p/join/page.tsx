import type { Metadata, Viewport } from "next";
import Link from "@/components/ui/link";
import { MadhaavLogo, PoweredByMayur } from "@/components/brand/madhaav";
import { createAdminClient } from "@/lib/supabase/admin";
import { JoinWizard } from "./join-wizard";
import { pendingJoin } from "./pending";

export const metadata: Metadata = {
  title: "Create your account",
  manifest: "/p/manifest.webmanifest",
  icons: { icon: "/p/icon-192.png", apple: "/p/icon-192.png" },
};
export const viewport: Viewport = { themeColor: "#c8321f", width: "device-width", initialScale: 1 };
export const dynamic = "force-dynamic";

const PRIVACY_NOTE =
  "Madhaav Aesthetic keeps your name, contact details, health history, treatment notes, photos and bills to provide your care, send you appointment and bill updates by email and in this app, and meet medical and tax record rules. We don't sell your data or share it for advertising. You can download your data, ask for corrections or ask us to delete it from My profile → My data (Digital Personal Data Protection Act, 2023).";

/**
 * New-patient sign-up (the QR poster at reception points here, with ?branch=<code>). No sign-in needed;
 * the wizard verifies the mobile by SMS before anything is saved.
 */
export default async function JoinPage({ searchParams }: { searchParams: Promise<{ branch?: string }> }) {
  const { branch } = await searchParams;
  const { data: branches } = await createAdminClient().from("branches").select("id, name, code").eq("is_active", true).order("name");
  const list = branches ?? [];
  const preset = branch ? list.find((b) => b.code.toLowerCase() === String(branch).toLowerCase().slice(0, 20)) : undefined;
  // Reloaded mid-sign-up (e.g. an app update refreshed the page): continue where they were. Only the masked number reaches the browser.
  const pending = await pendingJoin();
  const initial = pending
    ? pending.step === "code"
      ? { step: "code" as const, masked: pending.masked, notice: "A code was sent to this number. Enter it below, or tap Resend." }
      : { step: "details" as const, masked: pending.masked, notice: "Your number is verified. Continue with your details." }
    : undefined;
  return (
    <main className="theme-madhaav min-h-screen bg-shell px-4 py-8 text-text">
      <div className="mx-auto w-full max-w-md">
        <MadhaavLogo priority className="mx-auto mb-6 w-48" />
        <div className="rounded-[var(--radius-card)] border border-border bg-surface p-5 shadow-[var(--shadow-card)] sm:p-7">
          <p className="eyebrow">{preset ? preset.name : "Patient portal"}</p>
          <h1 className="mt-1 font-display text-2xl">Create your account</h1>
          <p className="mb-5 mt-1 text-sm text-text-muted">Takes about 2 minutes. Then book your visit, and see your bills, prescriptions and reports any time.</p>
          <JoinWizard branches={list.map((b) => ({ id: b.id, name: b.name }))} defaultBranch={preset?.id ?? null} privacyNote={PRIVACY_NOTE} initial={initial} />
        </div>
        <p className="mt-6 text-center text-sm text-text-muted">
          Already registered at the clinic?{" "}
          <Link href="/p/login" className="font-semibold text-primary hover:underline">
            Sign in
          </Link>
        </p>
        <PoweredByMayur className="mt-8 justify-center" />
      </div>
    </main>
  );
}
