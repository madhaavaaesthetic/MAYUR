import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Doctors patients can be assigned to: active doctor-role staff plus super admins with a clinical specialization. */
export async function listDoctors() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("staff_profiles")
    .select("id, full_name, role_key, specialization")
    .eq("is_active", true)
    .in("role_key", ["doctor", "super_admin"])
    .order("full_name");
  return (data ?? [])
    .filter((s) => s.role_key === "doctor" || !!s.specialization)
    .map((s) => ({ id: s.id, label: s.full_name }));
}
