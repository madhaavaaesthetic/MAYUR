import type { Metadata } from "next";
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
      <Card>
        <CardHeader title="Change password" eyebrow={ctx.staff.email ?? undefined} />
        <PasswordForm action={changePassword} />
      </Card>
    </div>
  );
}
