import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { getStaffContext } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { PasswordForm } from "@/app/(admin)/account/password-form";
import { signOut } from "../login/actions";
import { setFirstPassword } from "./actions";

export const metadata: Metadata = { title: "Set your password" };
export const dynamic = "force-dynamic";

/** Shown until someone on a temporary password chooses their own (proxy.ts sends them here). */
export default async function SetPasswordPage() {
  const ctx = await getStaffContext();
  if (!ctx) redirect("/login");
  const { data } = await (await createClient()).auth.getClaims();
  if ((data?.claims?.app_metadata as { must_change_password?: boolean } | undefined)?.must_change_password !== true) redirect("/dashboard");

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-shell px-4 py-10">
      <div className="w-full max-w-sm">
        <Image src="/logo.png" alt="MAYUR" width={1812} height={868} priority className="mx-auto mb-8 h-auto w-44" />
        <div className="rounded-[var(--radius-card)] border border-border bg-surface shadow-[var(--shadow-card)]">
          <div className="px-5 pt-6">
            <p className="eyebrow">Welcome, {ctx.staff.fullName.split(" ")[0]}</p>
            <h1 className="mt-1 font-display text-2xl text-text">Choose your password</h1>
            <p className="mt-1 text-sm text-text-muted">You signed in with a temporary password. Set your own to continue. Use at least 10 characters; a short sentence works well.</p>
          </div>
          <PasswordForm action={setFirstPassword} />
        </div>
        <form action={signOut} className="mt-6 text-center">
          <button className="text-xs font-semibold text-text-muted hover:text-text">Sign out</button>
        </form>
      </div>
    </main>
  );
}
