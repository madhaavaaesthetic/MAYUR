import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { ChevronRight, Wallet } from "lucide-react";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { requireStaff } from "@/lib/auth/staff";
import { changePassword } from "./actions";
import { PasswordForm } from "./password-form";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage() {
  const ctx = await requireStaff();
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader eyebrow={ctx.staff.roleLabel} title="Your account" />
      <Link href="/account/payslips" className="group mb-5 flex items-center gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)] hover:border-primary/40">
        <Wallet className="size-5 text-primary" aria-hidden />
        <span className="flex-1">
          <span className="block font-semibold text-text">My payslips</span>
          <span className="text-xs text-text-muted">Salary for each 30-day pay cycle</span>
        </span>
        <ChevronRight className="size-4 text-text-faint group-hover:text-text" aria-hidden />
      </Link>
      <Card>
        <CardHeader title="Change password" eyebrow={ctx.staff.email ?? undefined} />
        <PasswordForm action={changePassword} />
      </Card>
    </div>
  );
}
