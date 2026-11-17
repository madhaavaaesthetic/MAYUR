"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function portalSignOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/p/login");
}
