"use server";

import { cookies } from "next/headers";
import { BRANCH_COOKIE, requireStaff } from "@/lib/auth/staff";

export async function switchBranch(formData: FormData) {
  const ctx = await requireStaff();
  const value = String(formData.get("branch") ?? "");
  const valid = (value === "all" && ctx.isSuperAdmin) || ctx.branches.some((b) => b.id === value);
  if (!valid) return;

  const cookieStore = await cookies();
  cookieStore.set(BRANCH_COOKIE, value, { path: "/", httpOnly: true, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 365 });
  // The caller refreshes the page afterwards (see the branch picker in the top bar).
}
