import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { QuoteCatalog } from "./widgets";

/** Load the branch's quotable catalogue: services and packages at this branch's price. */
export async function quoteCatalog(branchId: string): Promise<QuoteCatalog[]> {
  const supabase = await createClient();
  const [{ data: svc }, { data: pkg }] = await Promise.all([
    supabase.from("service_branch_prices").select("price_paise, services!inner(id, name, is_active)").eq("branch_id", branchId).eq("is_available", true).eq("services.is_active", true),
    supabase.from("package_branch_prices").select("price_paise, packages!inner(id, name, total_sessions, is_active)").eq("branch_id", branchId).eq("is_available", true).eq("packages.is_active", true),
  ]);
  return [
    ...(pkg ?? []).map((p) => {
      const x = p.packages as unknown as { id: string; name: string; total_sessions: number };
      return { kind: "package" as const, id: x.id, name: x.name, ratePaise: p.price_paise, sessions: x.total_sessions };
    }),
    ...(svc ?? []).map((p) => {
      const x = p.services as unknown as { id: string; name: string };
      return { kind: "service" as const, id: x.id, name: x.name, ratePaise: p.price_paise, sessions: null };
    }),
  ].sort((a, b) => a.name.localeCompare(b.name));
}
