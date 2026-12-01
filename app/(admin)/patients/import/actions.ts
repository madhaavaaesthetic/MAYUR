"use server";

import { revalidatePath } from "next/cache";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { importPatientSchema, toRow } from "../schema";
import { cleanRow, type ImportRow } from "./mapping";

export type ImportResult = {
  error?: string;
  imported?: number;
  duplicatesInFile?: number;
  alreadyRegistered?: { phone: string; code: string; name: string }[];
  invalid?: number;
  failedBatches?: number;
};

const MAX_ROWS = 5000;
const BATCH = 200;

export async function importPatients(branchId: string, rows: ImportRow[]): Promise<ImportResult> {
  const ctx = await requireStaff();
  if (!can(ctx, "patients", "create")) return { error: "You don't have permission to register patients." };
  if (!ctx.branches.some((b) => b.id === branchId)) return { error: "You can't register patients at that branch." };
  if (!Array.isArray(rows) || rows.length === 0) return { error: "No rows to import." };
  if (rows.length > MAX_ROWS) return { error: `Import at most ${MAX_ROWS} rows at a time; split the file.` };

  // Re-validate on the server: never trust the preview the browser sent.
  let invalid = 0;
  let duplicatesInFile = 0;
  const seen = new Set<string>();
  const valid: ReturnType<typeof toRow>[] = [];
  for (const raw of rows) {
    const { row, problems } = cleanRow(raw);
    const parsed = problems.length ? null : importPatientSchema.safeParse(row);
    if (!parsed?.success) {
      invalid++;
      continue;
    }
    if (seen.has(parsed.data.phone)) {
      duplicatesInFile++;
      continue;
    }
    seen.add(parsed.data.phone);
    valid.push(toRow(parsed.data, false));
  }

  const supabase = await createClient();
  const phones = valid.map((v) => v.phone);
  // Includes patients of other branches (shown by branch only), so one of them can't fail a whole batch.
  const existing = new Map<string, { code: string; name: string }>();
  for (let i = 0; i < phones.length; i += 500) {
    const { data } = await supabase.rpc("patient_phone_conflicts", { p_phones: phones.slice(i, i + 500) });
    for (const p of data ?? []) {
      if (p.phone) existing.set(p.phone, p.visible ? { code: p.code ?? "", name: p.full_name ?? "" } : { code: "—", name: `Registered at ${p.branch_name ?? "another branch"}` });
    }
  }

  const fresh = valid.filter((v) => !existing.has(v.phone));
  let imported = 0;
  let failedBatches = 0;
  for (let i = 0; i < fresh.length; i += BATCH) {
    const batch = fresh.slice(i, i + BATCH).map((r) => ({ ...r, source: r.source ?? "Import", business_id: ctx.staff.businessId, registered_branch_id: branchId }));
    const { error, count } = await supabase.from("patients").insert(batch, { count: "exact" });
    if (error) failedBatches++;
    else imported += count ?? batch.length;
  }

  revalidatePath("/patients");
  return {
    imported,
    duplicatesInFile,
    invalid,
    failedBatches,
    alreadyRegistered: [...existing.entries()].map(([phone, p]) => ({ phone, ...p })),
  };
}
