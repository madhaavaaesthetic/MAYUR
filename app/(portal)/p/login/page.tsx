import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PortalLoginForm } from "./login-form";

export const metadata: Metadata = { title: "My record · sign in" };
export const dynamic = "force-dynamic";

export default function PortalLoginPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-shell px-4 py-10">
      <div className="w-full max-w-sm">
        <Image src="/logo.png" alt="MAYUR" width={1812} height={868} priority className="mx-auto mb-8 h-auto w-44" />
        <div className="rounded-[var(--radius-card)] border border-border bg-surface p-6 shadow-[var(--shadow-card)] sm:p-7">
          <p className="eyebrow">Madhaav Aesthetic · Patient portal</p>
          <h1 className="mt-1 font-display text-2xl text-text">See your record</h1>
          <p className="mb-6 mt-1 text-sm text-text-muted">Your visits, bills and reports. We&apos;ll send a one-time code to your registered mobile.</p>
          <PortalLoginForm />
        </div>
        <p className="mt-6 text-center text-xs text-text-muted">
          Clinic staff? <Link href="/login" className="font-semibold text-peacock hover:underline">Staff sign in</Link>
        </p>
      </div>
    </main>
  );
}
