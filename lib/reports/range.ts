import { addDays, zonedToday } from "@/lib/time";

export const RANGE_PRESETS = [
  { key: "today", label: "Today" },
  { key: "7d", label: "Last 7 days" },
  { key: "month", label: "This month" },
  { key: "last-month", label: "Last month" },
  { key: "90d", label: "Last 90 days" },
  { key: "fy", label: "This financial year" },
] as const;

const isDate = (v?: string) => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Resolve ?range= / ?from=&to= into a date range (India time). Custom ranges are capped at 400 days. */
export function resolveRange(sp: { range?: string; from?: string; to?: string }) {
  const today = zonedToday("Asia/Kolkata");
  if (isDate(sp.from) && isDate(sp.to) && sp.from! <= sp.to!) {
    const from = sp.from! < addDays(sp.to!, -400) ? addDays(sp.to!, -400) : sp.from!;
    return { from, to: sp.to!, active: "custom" };
  }
  const monthStart = `${today.slice(0, 8)}01`;
  switch (sp.range) {
    case "today":
      return { from: today, to: today, active: "today" };
    case "7d":
      return { from: addDays(today, -6), to: today, active: "7d" };
    case "last-month": {
      const end = addDays(monthStart, -1);
      return { from: `${end.slice(0, 8)}01`, to: end, active: "last-month" };
    }
    case "90d":
      return { from: addDays(today, -89), to: today, active: "90d" };
    case "fy": {
      const y = Number(today.slice(0, 4));
      const start = Number(today.slice(5, 7)) >= 4 ? `${y}-04-01` : `${y - 1}-04-01`;
      return { from: start, to: today, active: "fy" };
    }
    default:
      return { from: monthStart, to: today, active: "month" };
  }
}
