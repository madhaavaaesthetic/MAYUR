import { can, getStaffContext } from "@/lib/auth/staff";
import { toCsv } from "@/lib/csv";
import { createClient } from "@/lib/supabase/server";

/** GET /patients/export[?scope=branch] → CSV of patients (RLS limits rows to the user's business). */
export async function GET(request: Request) {
  const ctx = await getStaffContext();
  if (!ctx) return new Response("Unauthorized", { status: 401 });
  if (!can(ctx, "patients", "export")) return new Response("Forbidden", { status: 403 });

  const onlyBranch = new URL(request.url).searchParams.get("scope") === "branch" ? ctx.activeBranch : null;
  const supabase = await createClient();
  const rows: unknown[][] = [
    ["Patient code", "Name", "Mobile", "Email", "Gender", "Date of birth", "Profession", "Source", "Referred by", "Address", "City", "PIN", "Tags", "Registered branch", "Registered on", "Active"],
  ];

  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    let q = supabase
      .from("patients")
      .select("code, full_name, phone, email, gender, date_of_birth, profession, source, referred_by, address, tags, is_active, created_at, branches!patients_registered_branch_id_fkey(code)")
      .order("created_at")
      .range(from, from + PAGE - 1);
    if (onlyBranch) q = q.eq("registered_branch_id", onlyBranch.id);
    const { data, error } = await q;
    if (error) return new Response("Export failed", { status: 500 });
    for (const p of data ?? []) {
      const a = (p.address ?? {}) as { line1?: string; city?: string; postal_code?: string };
      rows.push([
        p.code,
        p.full_name,
        p.phone,
        p.email,
        p.gender,
        p.date_of_birth,
        p.profession,
        p.source,
        p.referred_by,
        a.line1,
        a.city,
        a.postal_code,
        p.tags.join(", "),
        (p.branches as { code: string } | null)?.code,
        p.created_at.slice(0, 10),
        p.is_active ? "Yes" : "No",
      ]);
    }
    if (!data || data.length < PAGE) break;
  }

  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="mayur-patients-${onlyBranch ? onlyBranch.code + "-" : ""}${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
