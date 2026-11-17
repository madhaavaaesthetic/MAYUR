import { authorized, json, resolveBranch } from "@/lib/public-api";
import { availability } from "@/lib/scheduling";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/**
 * GET /api/public/v1/availability?clinic=berhampur&date=2026-11-20[&minutes=30]
 * → { state, open: ["10:00", …], full: ["10:30", …] } for a walk-in consultation (no doctor chosen).
 */
export async function GET(request: Request) {
  if (!authorized(request)) return json({ error: "Unauthorized" }, 401);
  const url = new URL(request.url);
  const clinic = url.searchParams.get("clinic") ?? "";
  const date = url.searchParams.get("date") ?? "";
  const minutes = Math.min(240, Math.max(15, Number(url.searchParams.get("minutes") ?? 30) || 30));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: "date must be YYYY-MM-DD" }, 422);

  const db = createAdminClient();
  const branch = await resolveBranch(db, clinic);
  if (!branch) return json({ error: "Unknown clinic" }, 404);

  const { days } = await availability({ branchId: branch.id, from: date, days: 1, durationMinutes: minutes }, db);
  const day = days[0]!;
  return json({
    clinic: branch.code,
    date,
    state: day.state,
    label: day.label ?? null,
    open: day.slots.filter((s) => s.status === "open").map((s) => hhmm(s.start)),
    full: day.slots.filter((s) => s.status !== "open").map((s) => hhmm(s.start)),
  });
}
