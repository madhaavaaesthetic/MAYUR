import type { Metadata } from "next";
import Image from "next/image";
import Link from "@/components/ui/link";
import { redirect } from "next/navigation";
import { getStaffContext } from "@/lib/auth/staff";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };
export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  if (await getStaffContext()) redirect("/dashboard");
  const { next } = await searchParams;

  return (
    <main className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="bg-peacock-gradient relative hidden flex-col justify-between p-12 text-white lg:flex">
        <div className="w-fit rounded-2xl bg-white px-5 py-3 shadow-[0_8px_30px_rgba(0,0,0,0.18)]">
          <Image src="/brand/madhaav-logo.png" alt="Madhaav Aesthetic" width={900} height={459} priority className="h-auto w-48" />
        </div>
        <div>
          <h1 className="font-display text-5xl leading-tight">
            Every clinic.
            <br />
            One record.
          </h1>
          <p className="mt-5 max-w-md text-base text-white/85">
            Appointments, packages, billing, pharmacy and patient records for Berhampur, Thane and Bhiwadi.
          </p>
        </div>
        <p className="text-sm text-white/70">MAYUR · Madhaav Aesthetic &amp; Hair Youth Unified Record System</p>
      </section>

      <section className="flex items-center justify-center bg-shell p-6">
        <div className="w-full max-w-sm">
          <Image src="/logo.png" alt="MAYUR" width={1812} height={868} priority className="mx-auto mb-8 h-auto w-52" />
          <div className="rounded-[var(--radius-card)] border border-border bg-surface p-7 shadow-[var(--shadow-card)]">
            <h2 className="font-display text-2xl text-text">Staff sign in</h2>
            <p className="mb-6 mt-1 text-sm text-text-muted">Use the email your clinic admin set up for you.</p>
            <LoginForm next={next} />
          </div>
          <p className="mt-6 text-center text-xs text-text-muted">
            Patient? <Link href="/p/login" className="font-semibold text-peacock hover:underline">See your record</Link>
          </p>
        </div>
      </section>
    </main>
  );
}
