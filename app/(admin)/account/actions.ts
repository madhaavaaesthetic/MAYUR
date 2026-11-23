"use server";

import { setOwnPassword, type PasswordState } from "@/lib/auth/password";
import { requireStaff } from "@/lib/auth/staff";

export type { PasswordState };

export async function changePassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  await requireStaff();
  return setOwnPassword(String(formData.get("password") ?? ""), String(formData.get("confirm") ?? ""));
}
