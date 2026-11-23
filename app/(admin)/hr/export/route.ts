import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";

const csv = (v: unknown) => {
  let s = v == null ? "" : String(v);
  // Spreadsheet apps run cells that start with = + - @ (or tab / CR) as formulas: show them as text.
  if (/^[=+\-@\t\r]/.test(s) && typeof v !== "number") s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Attendance for a month as CSV, one row per staff per day — the input for salary calculation (Admin/HR SOP). */
export async function GET(request: Request) {
  const ctx = await requireStaff();
  if (!can(ctx, "hr", "approve") && !can(ctx, "hr", "edit")) return new Response("Forbidden", { status: 403 });
  const month = new URL(request.url).searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return new Response("Bad month", { status: 400 });
  const [y, m] = month.split("-").map(Number);
  const from = `${month}-01`;
  const to = new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);
  const supabase = await createClient();
  const { data } = await supabase
    .from("staff_attendance")
    .select("work_date, check_in_at, check_out_at, late_minutes, break_minutes, lunch_batch, handover_note, staff_profiles(full_name, employee_code, role_key, roles(label)), branches(code)")
    .gte("work_date", from)
    .lte("work_date", to)
    .order("work_date");
  const t = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }) : "");
  const lines = [
    ["Date", "Employee", "Employee code", "Role", "Branch", "Check in", "Check out", "Late minutes", "Break minutes", "Hours", "Lunch batch", "Handover"].join(","),
    ...(data ?? []).map((r) => {
      const s = r.staff_profiles as { full_name: string; employee_code: string | null; role_key: string; roles: { label: string } | null } | null;
      const hours = r.check_out_at ? ((new Date(r.check_out_at).getTime() - new Date(r.check_in_at).getTime()) / 3.6e6 - r.break_minutes / 60).toFixed(2) : "";
      return [r.work_date, s?.full_name, s?.employee_code, s?.roles?.label ?? s?.role_key, (r.branches as { code: string } | null)?.code, t(r.check_in_at), t(r.check_out_at), r.late_minutes, r.break_minutes, hours, r.lunch_batch, r.handover_note]
        .map(csv)
        .join(",");
    }),
  ];
  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="attendance-${month}.csv"` },
  });
}
