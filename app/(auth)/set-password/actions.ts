"use server";

import { redirect } from "next/navigation";
import { setOwnPassword, type PasswordState } from "@/lib/auth/password";
import { getStaffContext } from "@/lib/auth/staff";

/** First sign-in with a temporary password: choose your own, then into the app. */
export async function setFirstPassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  if (!(await getStaffContext())) redirect("/login");
  const r = await setOwnPassword(String(formData.get("password") ?? ""), String(formData.get("confirm") ?? ""));
  if (r.error) return r;
  redirect("/dashboard?welcome=1");
}
