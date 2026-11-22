import "server-only";
import { createClient } from "@/lib/supabase/server";

/** Setting values for a branch: the branch's own row wins over the business-wide one. */
export async function branchSettings(branchId: string, keys: string[]): Promise<Record<string, unknown>> {
  const supabase = await createClient();
  const { data } = await supabase.from("settings").select("key, value, branch_id").in("key", keys).or(`branch_id.is.null,branch_id.eq.${branchId}`);
  const out: Record<string, unknown> = {};
  for (const r of (data ?? []).sort((a, b) => (a.branch_id ? 1 : 0) - (b.branch_id ? 1 : 0))) out[r.key] = r.value;
  return out;
}

/** Google review link + the minimum overall rating that prompts staff to ask for a review (PRD §6.13). */
export async function reviewSettings(branchId: string) {
  const s = await branchSettings(branchId, ["feedback.google_review_url", "feedback.review_min_rating"]);
  const url = typeof s["feedback.google_review_url"] === "string" && /^https:\/\//.test(s["feedback.google_review_url"] as string) ? (s["feedback.google_review_url"] as string) : null;
  const min = Number(s["feedback.review_min_rating"] ?? 4);
  return { url, minRating: min >= 1 && min <= 5 ? min : 4 };
}
