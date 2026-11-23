"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export type SignInState = { error?: string; email?: string };

const schema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
  next: z.string().optional(),
});

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0]?.message, email };

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error || !data.user) return { error: "Incorrect email or password.", email };

  // A valid Supabase login is not enough: it must belong to an active staff member.
  const { data: staff } = await supabase
    .from("staff_profiles")
    .select("id")
    .eq("user_id", data.user.id)
    .eq("is_active", true)
    .maybeSingle();
  if (!staff) {
    await supabase.auth.signOut();
    return { error: "This account doesn't have staff access. Ask your clinic admin.", email };
  }

  // Temporary password (new login or admin reset): choose your own first.
  if ((data.user.app_metadata as { must_change_password?: boolean } | undefined)?.must_change_password === true) redirect("/set-password");

  const next = parsed.data.next;
  // Same-site paths only: "//host" and "/\host" are protocol-relative in browsers, so both are refused.
  redirect(next && /^\/(?![/\\])[^\\\s]*$/.test(next) && next.length <= 500 ? next : "/dashboard");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
