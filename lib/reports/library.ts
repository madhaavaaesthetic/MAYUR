import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { achievements } from "@/lib/commissions";
import { addDays, zonedToUtcIso } from "@/lib/time";

/** PRD §6.14 report library: each report = parameterised query + table + CSV export. */
export type ColType = "text" | "int" | "num" | "inr" | "pct" | "date";
export type Col = { key: string; label: string; type?: ColType };
export type Row = Record<string, string | number | null>;
export type ReportResult = { columns: Col[]; rows: Row[]; note?: string; totals?: Row };
type Supabase = Awaited<ReturnType<typeof createClient>>;
export type ReportCtx = { supabase: Supabase; from: string; to: string; branchIds: string[]; branches: { id: string; name: string; code: string }[] };
export type ReportDef = {
  key: string;
  group: string;
  title: string;
  description: string;
  perm: [string, string];
  superOnly?: boolean;
  /** true = a point-in-time list that ignores the date range */
  snapshot?: boolean;
  run: (c: ReportCtx) => Promise<ReportResult>;
};

const TZ = "Asia/Kolkata";
const ts = (c: ReportCtx) => ({ gte: zonedToUtcIso(c.from, 0, TZ), lt: zonedToUtcIso(addDays(c.to, 1), 0, TZ) });
const localDate = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
const localTime = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: TZ });
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const label = (s: string | null | undefined) => (s ? s.replace(/_/g, " ") : "—");
type Named = { full_name: string } | null;
const nm = (x: unknown) => (x as Named)?.full_name ?? "—";

/** Group rows by a key and fold numbers. */
function groupBy<T>(items: T[], key: (t: T) => string, fold: (acc: Record<string, number>, t: T) => void) {
  const m = new Map<string, Record<string, number>>();
  for (const t of items) {
    const k = key(t);
    const acc = m.get(k) ?? {};
    fold(acc, t);
    m.set(k, acc);
  }
  return m;
}
const inc = (acc: Record<string, number>, k: string, v = 1) => (acc[k] = (acc[k] ?? 0) + v);
const sumRows = (rows: Row[], keys: string[], labelKey: string): Row => Object.fromEntries([[labelKey, "Total"], ...keys.map((k) => [k, rows.reduce((s, r) => s + (Number(r[k]) || 0), 0)])]);

// ───────────────────────── Appointments ─────────────────────────

async function appointments(c: ReportCtx) {
  const t = ts(c);
  const { data } = await c.supabase
    .from("appointments")
    .select("id, ref, status, source, starts_at, ends_at, branch_id, patient_id, guest_name, room_id, staff:staff_profiles!appointments_staff_id_fkey(full_name), rooms(name), patients(full_name, created_at), appointment_services(services(name))")
    .in("branch_id", c.branchIds)
    .gte("starts_at", t.gte)
    .lt("starts_at", t.lt)
    .neq("status", "draft")
    .order("starts_at")
    .limit(20000);
  return data ?? [];
}
const minutes = (a: { starts_at: string; ends_at: string }) => Math.max(0, (new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60000);

const APPOINTMENT_REPORTS: ReportDef[] = [
  {
    key: "appt-list",
    group: "Appointments",
    title: "Appointment list",
    description: "Every appointment in the period with provider, services and status.",
    perm: ["appointments", "view"],
    run: async (c) => {
      const rows = (await appointments(c)).map((a) => ({
        date: localDate(a.starts_at),
        time: localTime(a.starts_at),
        ref: a.ref,
        patient: (a.patients as { full_name: string } | null)?.full_name ?? `${a.guest_name ?? "—"} (enquiry)`,
        provider: nm(a.staff),
        services: ((a.appointment_services ?? []) as { services: { name: string } | null }[]).map((s) => s.services?.name).filter(Boolean).join(", "),
        status: label(a.status),
        source: label(a.source),
      }));
      return {
        columns: [
          { key: "date", label: "Date", type: "date" },
          { key: "time", label: "Time" },
          { key: "ref", label: "Ref" },
          { key: "patient", label: "Patient" },
          { key: "provider", label: "Provider" },
          { key: "services", label: "Services" },
          { key: "status", label: "Status" },
          { key: "source", label: "Source" },
        ],
        rows,
      };
    },
  },
  {
    key: "appt-funnel",
    group: "Appointments",
    title: "Status funnel",
    description: "How many bookings reached each status.",
    perm: ["appointments", "view"],
    run: async (c) => {
      const list = await appointments(c);
      const order = ["tentative", "scheduled", "confirmed", "checked_in", "engaged", "completed", "no_show", "cancelled"];
      const m = groupBy(list, (a) => a.status, (acc) => inc(acc, "n"));
      const rows = order.filter((s) => m.has(s)).map((s) => ({ status: label(s), count: m.get(s)!.n ?? 0, share: pct(m.get(s)!.n ?? 0, list.length) }));
      return { columns: [{ key: "status", label: "Status" }, { key: "count", label: "Appointments", type: "int" }, { key: "share", label: "Share", type: "pct" }], rows, totals: { status: "Total", count: list.length, share: 100 } };
    },
  },
  {
    key: "appt-noshow",
    group: "Appointments",
    title: "No-shows & cancellations",
    description: "No-show and cancellation rate by provider.",
    perm: ["appointments", "view"],
    run: async (c) => {
      const m = groupBy(await appointments(c), (a) => nm(a.staff), (acc, a) => {
        inc(acc, "total");
        if (a.status === "completed") inc(acc, "completed");
        if (a.status === "no_show") inc(acc, "noshow");
        if (a.status === "cancelled") inc(acc, "cancelled");
      });
      const rows = [...m].map(([k, v]) => ({ provider: k, total: v.total ?? 0, completed: v.completed ?? 0, noshow: v.noshow ?? 0, cancelled: v.cancelled ?? 0, noshow_pct: pct(v.noshow ?? 0, v.total ?? 0), cancel_pct: pct(v.cancelled ?? 0, v.total ?? 0) }));
      return {
        columns: [
          { key: "provider", label: "Provider" },
          { key: "total", label: "Booked", type: "int" },
          { key: "completed", label: "Completed", type: "int" },
          { key: "noshow", label: "No-shows", type: "int" },
          { key: "cancelled", label: "Cancelled", type: "int" },
          { key: "noshow_pct", label: "No-show %", type: "pct" },
          { key: "cancel_pct", label: "Cancel %", type: "pct" },
        ],
        rows: rows.sort((a, b) => b.total - a.total),
      };
    },
  },
  {
    key: "appt-new-existing",
    group: "Appointments",
    title: "New vs existing patients",
    description: "Visits by patients registered in the period vs returning patients.",
    perm: ["appointments", "view"],
    run: async (c) => {
      const list = (await appointments(c)).filter((a) => a.patient_id && !["cancelled", "no_show"].includes(a.status));
      const isNew = (a: (typeof list)[number]) => {
        const created = (a.patients as { created_at: string } | null)?.created_at;
        return !!created && localDate(created) >= c.from;
      };
      const rows = [true, false].map((n) => {
        const xs = list.filter((a) => isNew(a) === n);
        return { kind: n ? "New (registered in period)" : "Existing", visits: xs.length, patients: new Set(xs.map((a) => a.patient_id)).size, share: pct(xs.length, list.length) };
      });
      return { columns: [{ key: "kind", label: "Patients" }, { key: "visits", label: "Visits", type: "int" }, { key: "patients", label: "Unique patients", type: "int" }, { key: "share", label: "Share of visits", type: "pct" }], rows };
    },
  },
  {
    key: "appt-source",
    group: "Appointments",
    title: "Booking source analysis",
    description: "Where bookings came from (front desk, phone, website, portal…).",
    perm: ["appointments", "view"],
    run: async (c) => {
      const list = await appointments(c);
      const m = groupBy(list, (a) => label(a.source), (acc, a) => {
        inc(acc, "n");
        if (a.status === "completed") inc(acc, "done");
      });
      const rows = [...m].map(([k, v]) => ({ source: k, bookings: v.n ?? 0, completed: v.done ?? 0, share: pct(v.n ?? 0, list.length) })).sort((a, b) => b.bookings - a.bookings);
      return { columns: [{ key: "source", label: "Source" }, { key: "bookings", label: "Bookings", type: "int" }, { key: "completed", label: "Completed", type: "int" }, { key: "share", label: "Share", type: "pct" }], rows };
    },
  },
  {
    key: "appt-doctor-util",
    group: "Appointments",
    title: "Provider utilisation",
    description: "Booked hours and visits per doctor / therapist.",
    perm: ["appointments", "view"],
    run: async (c) => {
      const list = (await appointments(c)).filter((a) => !["cancelled", "no_show"].includes(a.status));
      const days = new Set<string>();
      const m = groupBy(list, (a) => nm(a.staff), (acc, a) => {
        inc(acc, "n");
        inc(acc, "min", minutes(a));
        if (a.status === "completed") inc(acc, "done");
        days.add(`${nm(a.staff)}|${localDate(a.starts_at)}`);
      });
      const rows = [...m].map(([k, v]) => {
        const d = [...days].filter((x) => x.startsWith(`${k}|`)).length;
        return { provider: k, visits: v.n ?? 0, completed: v.done ?? 0, hours: Math.round(((v.min ?? 0) / 60) * 10) / 10, days: d, per_day: d ? Math.round(((v.n ?? 0) / d) * 10) / 10 : 0 };
      });
      return {
        columns: [
          { key: "provider", label: "Provider" },
          { key: "visits", label: "Visits", type: "int" },
          { key: "completed", label: "Completed", type: "int" },
          { key: "hours", label: "Booked hours", type: "num" },
          { key: "days", label: "Days worked", type: "int" },
          { key: "per_day", label: "Visits / day", type: "num" },
        ],
        rows: rows.sort((a, b) => b.hours - a.hours),
      };
    },
  },
  {
    key: "appt-room-util",
    group: "Appointments",
    title: "Room utilisation",
    description: "Booked hours per room.",
    perm: ["appointments", "view"],
    run: async (c) => {
      const list = (await appointments(c)).filter((a) => !["cancelled", "no_show"].includes(a.status));
      const m = groupBy(list, (a) => (a.rooms as { name: string } | null)?.name ?? "No room", (acc, a) => {
        inc(acc, "n");
        inc(acc, "min", minutes(a));
      });
      const rows = [...m].map(([k, v]) => ({ room: k, visits: v.n ?? 0, hours: Math.round(((v.min ?? 0) / 60) * 10) / 10 })).sort((a, b) => b.hours - a.hours);
      return { columns: [{ key: "room", label: "Room" }, { key: "visits", label: "Visits", type: "int" }, { key: "hours", label: "Booked hours", type: "num" }], rows };
    },
  },
];

// ───────────────────────── Revenue ─────────────────────────

async function invoiceLines(c: ReportCtx) {
  const { data } = await c.supabase
    .from("invoice_items")
    .select("kind, description, qty, gross_paise, discount_paise, discount_label, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, gst_pct, performed_by, performer:staff_profiles!invoice_items_performed_by_fkey(full_name), invoices!inner(number, invoice_date, branch_id, status, salesperson_id, patients(full_name), salesperson:staff_profiles!invoices_salesperson_id_fkey(full_name))")
    .in("invoices.branch_id", c.branchIds)
    .gte("invoices.invoice_date", c.from)
    .lte("invoices.invoice_date", c.to)
    .neq("invoices.status", "void")
    .limit(50000);
  return (data ?? []).map((l) => ({ ...l, inv: l.invoices as unknown as { number: string; invoice_date: string; branch_id: string; patients: Named; salesperson: Named } }));
}
async function invoices(c: ReportCtx) {
  const { data } = await c.supabase
    .from("invoices")
    .select("id, number, invoice_date, branch_id, total_paise, amount_paid_paise, credited_paise, balance_paise, discount_paise, revenue_source, patients(full_name)")
    .in("branch_id", c.branchIds)
    .neq("status", "void")
    .gte("invoice_date", c.from)
    .lte("invoice_date", c.to)
    .limit(20000);
  return data ?? [];
}
const KIND: Record<string, string> = { service: "Procedures / services", package: "Packages", consultation: "Consultations", product: "Products", other: "Other" };

const REVENUE_REPORTS: ReportDef[] = [
  {
    key: "rev-stream",
    group: "Revenue",
    title: "Revenue by stream",
    description: "Consultations, procedures, packages and products: billed, discount, taxable.",
    perm: ["billing", "view"],
    run: async (c) => {
      const m = groupBy(await invoiceLines(c), (l) => KIND[l.kind] ?? l.kind, (acc, l) => {
        inc(acc, "lines");
        inc(acc, "gross", l.gross_paise);
        inc(acc, "disc", l.discount_paise);
        inc(acc, "taxable", l.taxable_paise);
        inc(acc, "total", l.total_paise);
      });
      const all = [...m.values()].reduce((s, v) => s + (v.total ?? 0), 0);
      const rows = [...m].map(([k, v]) => ({ stream: k, lines: v.lines ?? 0, gross: v.gross ?? 0, discount: v.disc ?? 0, taxable: v.taxable ?? 0, billed: v.total ?? 0, share: pct(v.total ?? 0, all) })).sort((a, b) => b.billed - a.billed);
      return {
        columns: [
          { key: "stream", label: "Stream" },
          { key: "lines", label: "Lines", type: "int" },
          { key: "gross", label: "Gross", type: "inr" },
          { key: "discount", label: "Discount", type: "inr" },
          { key: "taxable", label: "Taxable", type: "inr" },
          { key: "billed", label: "Billed (incl. GST)", type: "inr" },
          { key: "share", label: "Share", type: "pct" },
        ],
        rows,
        totals: sumRows(rows, ["lines", "gross", "discount", "taxable", "billed"], "stream"),
      };
    },
  },
  {
    key: "rev-mode",
    group: "Revenue",
    title: "Collections by payment mode",
    description: "Money received in the period, split by cash / UPI / card / wallet …",
    perm: ["billing", "view"],
    run: async (c) => {
      const t = ts(c);
      const { data } = await c.supabase.from("payment_splits").select("method, amount_paise, payments!inner(branch_id, status, received_at)").in("payments.branch_id", c.branchIds).eq("payments.status", "completed").gte("payments.received_at", t.gte).lt("payments.received_at", t.lt).limit(50000);
      const m = groupBy(data ?? [], (s) => label(s.method), (acc, s) => {
        inc(acc, "n");
        inc(acc, "amt", s.amount_paise);
      });
      const all = (data ?? []).reduce((s, x) => s + x.amount_paise, 0);
      const rows = [...m].map(([k, v]) => ({ mode: k, payments: v.n ?? 0, amount: v.amt ?? 0, share: pct(v.amt ?? 0, all) })).sort((a, b) => b.amount - a.amount);
      return { columns: [{ key: "mode", label: "Mode" }, { key: "payments", label: "Payments", type: "int" }, { key: "amount", label: "Collected", type: "inr" }, { key: "share", label: "Share", type: "pct" }], rows, totals: sumRows(rows, ["payments", "amount"], "mode") };
    },
  },
  {
    key: "rev-branch",
    group: "Revenue",
    title: "Revenue by branch",
    description: "Billed, collected, credit notes and outstanding per branch.",
    perm: ["billing", "view"],
    run: async (c) => {
      const inv = await invoices(c);
      const rows = c.branches
        .filter((b) => c.branchIds.includes(b.id))
        .map((b) => {
          const xs = inv.filter((i) => i.branch_id === b.id);
          return {
            branch: b.name,
            invoices: xs.length,
            billed: xs.reduce((s, i) => s + i.total_paise, 0),
            credited: xs.reduce((s, i) => s + i.credited_paise, 0),
            paid: xs.reduce((s, i) => s + i.amount_paid_paise, 0),
            outstanding: xs.reduce((s, i) => s + Math.max(0, i.balance_paise), 0),
          };
        });
      return {
        columns: [
          { key: "branch", label: "Branch" },
          { key: "invoices", label: "Invoices", type: "int" },
          { key: "billed", label: "Billed", type: "inr" },
          { key: "credited", label: "Credit notes", type: "inr" },
          { key: "paid", label: "Paid against these", type: "inr" },
          { key: "outstanding", label: "Outstanding", type: "inr" },
        ],
        rows,
        totals: sumRows(rows, ["invoices", "billed", "credited", "paid", "outstanding"], "branch"),
      };
    },
  },
  {
    key: "rev-salesperson",
    group: "Revenue",
    title: "Revenue by salesperson",
    description: "Billed value where each person is the salesperson on the invoice.",
    perm: ["billing", "view"],
    run: async (c) => {
      const m = groupBy(await invoiceLines(c), (l) => l.inv.salesperson?.full_name ?? "No salesperson", (acc, l) => {
        inc(acc, "billed", l.total_paise);
        inc(acc, "disc", l.discount_paise);
      });
      const rows = [...m].map(([k, v]) => ({ person: k, billed: v.billed ?? 0, discount: v.disc ?? 0 })).sort((a, b) => b.billed - a.billed);
      return { columns: [{ key: "person", label: "Salesperson" }, { key: "billed", label: "Billed", type: "inr" }, { key: "discount", label: "Discount given", type: "inr" }], rows, totals: sumRows(rows, ["billed", "discount"], "person") };
    },
  },
  {
    key: "rev-doctor",
    group: "Revenue",
    title: "Revenue by doctor / performer",
    description: "Billed services and consultations by who performed them.",
    perm: ["billing", "view"],
    run: async (c) => {
      const lines = (await invoiceLines(c)).filter((l) => ["service", "consultation"].includes(l.kind));
      const m = groupBy(lines, (l) => (l.performer as Named)?.full_name ?? "Not recorded", (acc, l) => {
        inc(acc, "n", Number(l.qty));
        inc(acc, "billed", l.total_paise);
      });
      const rows = [...m].map(([k, v]) => ({ person: k, units: v.n ?? 0, billed: v.billed ?? 0 })).sort((a, b) => b.billed - a.billed);
      return { columns: [{ key: "person", label: "Performed by" }, { key: "units", label: "Services", type: "num" }, { key: "billed", label: "Billed", type: "inr" }], rows, totals: sumRows(rows, ["units", "billed"], "person") };
    },
  },
  {
    key: "rev-discounts",
    group: "Revenue",
    title: "Discounts given",
    description: "Every discounted line with the percentage and who sold it.",
    perm: ["billing", "view"],
    run: async (c) => {
      const rows = (await invoiceLines(c))
        .filter((l) => l.discount_paise > 0)
        .map((l) => ({ date: l.inv.invoice_date, invoice: l.inv.number, patient: l.inv.patients?.full_name ?? "—", item: l.description, gross: l.gross_paise, discount: l.discount_paise, pct: pct(l.discount_paise, l.gross_paise), note: l.discount_label ?? "", by: l.inv.salesperson?.full_name ?? "—" }))
        .sort((a, b) => b.date.localeCompare(a.date));
      return {
        columns: [
          { key: "date", label: "Date", type: "date" },
          { key: "invoice", label: "Invoice" },
          { key: "patient", label: "Patient" },
          { key: "item", label: "Item" },
          { key: "gross", label: "Gross", type: "inr" },
          { key: "discount", label: "Discount", type: "inr" },
          { key: "pct", label: "%", type: "pct" },
          { key: "note", label: "Reason" },
          { key: "by", label: "Salesperson" },
        ],
        rows,
        totals: sumRows(rows, ["gross", "discount"], "date"),
      };
    },
  },
  {
    key: "rev-dues-aging",
    group: "Revenue",
    title: "Outstanding dues ageing",
    description: "Unpaid balances today, bucketed by age (ignores the date range).",
    perm: ["billing", "view"],
    snapshot: true,
    run: async (c) => {
      const { data } = await c.supabase.from("invoices").select("number, invoice_date, balance_paise, total_paise, patients(full_name, phone)").in("branch_id", c.branchIds).neq("status", "void").gt("balance_paise", 0).order("invoice_date").limit(5000);
      const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
      const rows = (data ?? []).map((i) => {
        const age = Math.round((new Date(today).getTime() - new Date(i.invoice_date).getTime()) / 86400000);
        return { invoice: i.number, date: i.invoice_date, patient: (i.patients as { full_name: string } | null)?.full_name ?? "—", phone: (i.patients as { phone: string | null } | null)?.phone ?? "", total: i.total_paise, balance: i.balance_paise, age, bucket: age <= 30 ? "0–30 days" : age <= 60 ? "31–60 days" : age <= 90 ? "61–90 days" : "90+ days" };
      });
      const b = groupBy(rows, (r) => r.bucket, (acc, r) => inc(acc, "v", r.balance));
      return {
        columns: [
          { key: "invoice", label: "Invoice" },
          { key: "date", label: "Date", type: "date" },
          { key: "patient", label: "Patient" },
          { key: "phone", label: "Phone" },
          { key: "total", label: "Invoice total", type: "inr" },
          { key: "balance", label: "Balance", type: "inr" },
          { key: "age", label: "Days", type: "int" },
          { key: "bucket", label: "Bucket" },
        ],
        rows,
        totals: sumRows(rows, ["total", "balance"], "invoice"),
        note: ["0–30 days", "31–60 days", "61–90 days", "90+ days"].map((k) => `${k}: ₹${((b.get(k)?.v ?? 0) / 100).toLocaleString("en-IN")}`).join(" · "),
      };
    },
  },
  {
    key: "rev-gst",
    group: "Revenue",
    title: "GST summary (rate-wise)",
    description: "Taxable value and CGST / SGST / IGST by GST rate, for the CA.",
    perm: ["billing", "view"],
    run: async (c) => {
      const m = groupBy(await invoiceLines(c), (l) => `${Number(l.gst_pct)}%`, (acc, l) => {
        inc(acc, "taxable", l.taxable_paise);
        inc(acc, "cgst", l.cgst_paise);
        inc(acc, "sgst", l.sgst_paise);
        inc(acc, "igst", l.igst_paise);
        inc(acc, "total", l.total_paise);
      });
      const rows = [...m].map(([k, v]) => ({ rate: k, taxable: v.taxable ?? 0, cgst: v.cgst ?? 0, sgst: v.sgst ?? 0, igst: v.igst ?? 0, total: v.total ?? 0 })).sort((a, b) => parseFloat(a.rate) - parseFloat(b.rate));
      return {
        columns: [
          { key: "rate", label: "GST rate" },
          { key: "taxable", label: "Taxable value", type: "inr" },
          { key: "cgst", label: "CGST", type: "inr" },
          { key: "sgst", label: "SGST", type: "inr" },
          { key: "igst", label: "IGST", type: "inr" },
          { key: "total", label: "Invoice value", type: "inr" },
        ],
        rows,
        totals: sumRows(rows, ["taxable", "cgst", "sgst", "igst", "total"], "rate"),
        note: "Credit notes are listed separately (Credit notes report) and reduce the GST payable for the period.",
      };
    },
  },
  {
    key: "rev-credit-notes",
    group: "Revenue",
    title: "Credit notes",
    description: "Credit notes issued, with the tax reversed.",
    perm: ["billing", "view"],
    run: async (c) => {
      const { data } = await c.supabase.from("credit_notes").select("number, note_date, reason, taxable_paise, cgst_paise, sgst_paise, igst_paise, amount_paise, to_wallet_paise, invoices(number), patients(full_name)").in("branch_id", c.branchIds).gte("note_date", c.from).lte("note_date", c.to).order("note_date").limit(5000);
      const rows = (data ?? []).map((n) => ({ number: n.number, date: n.note_date, invoice: (n.invoices as { number: string } | null)?.number ?? "—", patient: nm(n.patients), reason: n.reason, taxable: n.taxable_paise, gst: n.cgst_paise + n.sgst_paise + n.igst_paise, amount: n.amount_paise, wallet: n.to_wallet_paise }));
      return {
        columns: [
          { key: "number", label: "Credit note" },
          { key: "date", label: "Date", type: "date" },
          { key: "invoice", label: "Against invoice" },
          { key: "patient", label: "Patient" },
          { key: "reason", label: "Reason" },
          { key: "taxable", label: "Taxable", type: "inr" },
          { key: "gst", label: "GST", type: "inr" },
          { key: "amount", label: "Amount", type: "inr" },
          { key: "wallet", label: "To wallet", type: "inr" },
        ],
        rows,
        totals: sumRows(rows, ["taxable", "gst", "amount", "wallet"], "number"),
      };
    },
  },
  {
    key: "rev-wallet",
    group: "Revenue",
    title: "Wallet liability",
    description: "Advance / wallet balances the clinic owes patients today.",
    perm: ["billing", "view"],
    snapshot: true,
    run: async (c) => {
      const { data } = await c.supabase.from("wallets").select("balance_paise, updated_at, patients(full_name, code, phone)").gt("balance_paise", 0).order("balance_paise", { ascending: false }).limit(5000);
      const rows = (data ?? []).map((w) => {
        const p = w.patients as { full_name: string; code: string; phone: string | null } | null;
        return { patient: p ? `${p.full_name} (${p.code})` : "—", phone: p?.phone ?? "", balance: w.balance_paise, updated: localDate(w.updated_at) };
      });
      return { columns: [{ key: "patient", label: "Patient" }, { key: "phone", label: "Phone" }, { key: "balance", label: "Wallet balance", type: "inr" }, { key: "updated", label: "Last change", type: "date" }], rows, totals: sumRows(rows, ["balance"], "patient") };
    },
  },
  {
    key: "rev-package-recognition",
    group: "Revenue",
    title: "Package revenue recognition",
    description: "Package value earned (sessions done) vs still owed to patients (sessions left).",
    perm: ["billing", "view"],
    snapshot: true,
    run: async (c) => {
      const { data } = await c.supabase.from("package_instances").select("name, price_paise, total_sessions, start_date, status, patients(full_name), package_instance_sessions(status)").in("branch_id", c.branchIds).in("status", ["active", "paused"]).limit(5000);
      const rows = (data ?? []).map((p) => {
        const done = ((p.package_instance_sessions ?? []) as { status: string }[]).filter((s) => s.status === "completed").length;
        const earned = p.total_sessions ? Math.round((p.price_paise * done) / p.total_sessions) : 0;
        return { patient: nm(p.patients), pkg: p.name, start: p.start_date, sessions: `${done}/${p.total_sessions}`, price: p.price_paise, earned, deferred: p.price_paise - earned };
      });
      return {
        columns: [
          { key: "patient", label: "Patient" },
          { key: "pkg", label: "Package" },
          { key: "start", label: "Started", type: "date" },
          { key: "sessions", label: "Sessions done" },
          { key: "price", label: "Price", type: "inr" },
          { key: "earned", label: "Recognised", type: "inr" },
          { key: "deferred", label: "Deferred", type: "inr" },
        ],
        rows,
        totals: sumRows(rows, ["price", "earned", "deferred"], "patient"),
      };
    },
  },
];

// ───────────────────────── Patients ─────────────────────────

async function patients(c: ReportCtx, registeredInRange: boolean) {
  let q = c.supabase.from("patients").select("id, full_name, code, phone, gender, date_of_birth, profession, source, created_at").in("registered_branch_id", c.branchIds).eq("is_active", true).limit(50000);
  if (registeredInRange) {
    const t = ts(c);
    q = q.gte("created_at", t.gte).lt("created_at", t.lt);
  }
  return (await q).data ?? [];
}
const ageOf = (dob: string | null) => (dob ? Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 86400000)) : null);
const band = (a: number | null) => (a == null ? "Unknown" : a < 18 ? "Under 18" : a < 25 ? "18–24" : a < 35 ? "25–34" : a < 45 ? "35–44" : a < 55 ? "45–54" : "55+");

const PATIENT_REPORTS: ReportDef[] = [
  {
    key: "pt-demographics",
    group: "Patients",
    title: "Demographics",
    description: "Active patients by age band and gender (all registered patients).",
    perm: ["patients", "view"],
    snapshot: true,
    run: async (c) => {
      const list = await patients(c, false);
      const order = ["Under 18", "18–24", "25–34", "35–44", "45–54", "55+", "Unknown"];
      const m = groupBy(list, (p) => band(ageOf(p.date_of_birth)), (acc, p) => {
        inc(acc, (p.gender ?? "unknown").toLowerCase());
        inc(acc, "total");
      });
      const rows = order.filter((k) => m.has(k)).map((k) => ({ band: k, female: m.get(k)!.female ?? 0, male: m.get(k)!.male ?? 0, other: (m.get(k)!.other ?? 0) + (m.get(k)!.unknown ?? 0), total: m.get(k)!.total ?? 0, share: pct(m.get(k)!.total ?? 0, list.length) }));
      return {
        columns: [{ key: "band", label: "Age" }, { key: "female", label: "Female", type: "int" }, { key: "male", label: "Male", type: "int" }, { key: "other", label: "Other / not stated", type: "int" }, { key: "total", label: "Total", type: "int" }, { key: "share", label: "Share", type: "pct" }],
        rows,
        totals: sumRows(rows, ["female", "male", "other", "total"], "band"),
      };
    },
  },
  {
    key: "pt-source",
    group: "Patients",
    title: "Acquisition source",
    description: "New patients registered in the period, by how they heard about us.",
    perm: ["patients", "view"],
    run: async (c) => {
      const list = await patients(c, true);
      const m = groupBy(list, (p) => p.source ?? "Not recorded", (acc) => inc(acc, "n"));
      const rows = [...m].map(([k, v]) => ({ source: k, patients: v.n ?? 0, share: pct(v.n ?? 0, list.length) })).sort((a, b) => b.patients - a.patients);
      return { columns: [{ key: "source", label: "Source" }, { key: "patients", label: "New patients", type: "int" }, { key: "share", label: "Share", type: "pct" }], rows, totals: { source: "Total", patients: list.length, share: 100 } };
    },
  },
  {
    key: "pt-profession",
    group: "Patients",
    title: "Professions",
    description: "Active patients by profession.",
    perm: ["patients", "view"],
    snapshot: true,
    run: async (c) => {
      const list = await patients(c, false);
      const m = groupBy(list, (p) => (p.profession?.trim() ? p.profession.trim() : "Not recorded"), (acc) => inc(acc, "n"));
      const rows = [...m].map(([k, v]) => ({ profession: k, patients: v.n ?? 0, share: pct(v.n ?? 0, list.length) })).sort((a, b) => b.patients - a.patients);
      return { columns: [{ key: "profession", label: "Profession" }, { key: "patients", label: "Patients", type: "int" }, { key: "share", label: "Share", type: "pct" }], rows };
    },
  },
  {
    key: "pt-retention",
    group: "Patients",
    title: "Retention & repeat visits",
    description: "Patients seen in the period by number of completed visits.",
    perm: ["patients", "view"],
    run: async (c) => {
      const list = (await appointments(c)).filter((a) => a.status === "completed" && a.patient_id);
      const per = groupBy(list, (a) => a.patient_id!, (acc) => inc(acc, "n"));
      const buckets = groupBy([...per.values()], (v) => ((v.n ?? 0) === 1 ? "1 visit" : (v.n ?? 0) === 2 ? "2 visits" : (v.n ?? 0) <= 5 ? "3–5 visits" : "6+ visits"), (acc) => inc(acc, "n"));
      const rows = ["1 visit", "2 visits", "3–5 visits", "6+ visits"].map((k) => ({ visits: k, patients: buckets.get(k)?.n ?? 0, share: pct(buckets.get(k)?.n ?? 0, per.size) }));
      return {
        columns: [{ key: "visits", label: "Visits in period" }, { key: "patients", label: "Patients", type: "int" }, { key: "share", label: "Share", type: "pct" }],
        rows,
        note: `Repeat rate: ${pct(per.size - (buckets.get("1 visit")?.n ?? 0), per.size)}% of ${per.size} patients came more than once.`,
      };
    },
  },
  {
    key: "pt-birthdays",
    group: "Patients",
    title: "Birthdays",
    description: "Patients whose birthday falls in the period.",
    perm: ["patients", "view"],
    run: async (c) => {
      const md = (d: string) => d.slice(5);
      const span = c.from.slice(0, 4) === c.to.slice(0, 4);
      const inRange = (dob: string) => (span ? md(dob) >= md(c.from) && md(dob) <= md(c.to) : md(dob) >= md(c.from) || md(dob) <= md(c.to));
      const rows = (await patients(c, false))
        .filter((p) => p.date_of_birth && inRange(p.date_of_birth))
        .map((p) => ({ patient: `${p.full_name} (${p.code})`, phone: p.phone ?? "", birthday: p.date_of_birth!.slice(5), turning: (ageOf(p.date_of_birth) ?? 0) + 1 }))
        .sort((a, b) => a.birthday.localeCompare(b.birthday));
      return { columns: [{ key: "birthday", label: "Birthday (MM-DD)" }, { key: "patient", label: "Patient" }, { key: "phone", label: "Phone" }, { key: "turning", label: "Turning", type: "int" }], rows };
    },
  },
];

// ───────────────────────── Clinical ─────────────────────────

const CLINICAL_REPORTS: ReportDef[] = [
  {
    key: "cl-procedures",
    group: "Clinical",
    title: "Procedure trends",
    description: "Treatments recorded by category and service.",
    perm: ["clinical", "view"],
    run: async (c) => {
      const t = ts(c);
      const { data } = await c.supabase.from("treatment_records").select("procedure_name, patient_id, services(name, service_categories(name))").in("branch_id", c.branchIds).gte("performed_at", t.gte).lt("performed_at", t.lt).limit(20000);
      const m = groupBy(data ?? [], (r) => {
        const s = r.services as { name: string; service_categories: { name: string } | null } | null;
        return `${s?.service_categories?.name ?? "Uncategorised"}|${s?.name ?? r.procedure_name ?? "—"}`;
      }, (acc) => inc(acc, "n"));
      const pts = groupBy(data ?? [], (r) => {
        const s = r.services as { name: string; service_categories: { name: string } | null } | null;
        return `${s?.service_categories?.name ?? "Uncategorised"}|${s?.name ?? r.procedure_name ?? "—"}|${r.patient_id}`;
      }, () => undefined);
      const rows = [...m].map(([k, v]) => {
        const [cat, svc] = k.split("|");
        return { category: cat!, service: svc!, treatments: v.n ?? 0, patients: [...pts.keys()].filter((x) => x.startsWith(`${k}|`)).length };
      }).sort((a, b) => a.category.localeCompare(b.category) || b.treatments - a.treatments);
      return { columns: [{ key: "category", label: "Category" }, { key: "service", label: "Service" }, { key: "treatments", label: "Treatments", type: "int" }, { key: "patients", label: "Patients", type: "int" }], rows, totals: sumRows(rows, ["treatments"], "category") };
    },
  },
  {
    key: "cl-sessions",
    group: "Clinical",
    title: "Package sessions completed",
    description: "Sessions done in the period, by package.",
    perm: ["clinical", "view"],
    run: async (c) => {
      const t = ts(c);
      const { data } = await c.supabase.from("package_instance_sessions").select("status, completed_at, package_instances!inner(name, branch_id)").eq("status", "completed").in("package_instances.branch_id", c.branchIds).gte("completed_at", t.gte).lt("completed_at", t.lt).limit(20000);
      const m = groupBy(data ?? [], (s) => (s.package_instances as unknown as { name: string }).name, (acc) => inc(acc, "n"));
      const rows = [...m].map(([k, v]) => ({ pkg: k, sessions: v.n ?? 0 })).sort((a, b) => b.sessions - a.sessions);
      return { columns: [{ key: "pkg", label: "Package" }, { key: "sessions", label: "Sessions completed", type: "int" }], rows, totals: sumRows(rows, ["sessions"], "pkg") };
    },
  },
  {
    key: "cl-packages-expiring",
    group: "Clinical",
    title: "Packages active / expiring",
    description: "Active packages with sessions left, soonest expiry first (ignores the date range).",
    perm: ["clinical", "view"],
    snapshot: true,
    run: async (c) => {
      const { data } = await c.supabase.from("package_instances").select("name, valid_till, total_sessions, status, patients(full_name, phone), package_instance_sessions(status)").in("branch_id", c.branchIds).eq("status", "active").order("valid_till", { nullsFirst: false }).limit(5000);
      const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
      const rows = (data ?? []).map((p) => {
        const done = ((p.package_instance_sessions ?? []) as { status: string }[]).filter((s) => s.status === "completed").length;
        const daysLeft = p.valid_till ? Math.round((new Date(p.valid_till).getTime() - new Date(today).getTime()) / 86400000) : null;
        return { patient: nm(p.patients), phone: (p.patients as { phone: string | null } | null)?.phone ?? "", pkg: p.name, left: p.total_sessions - done, valid_till: p.valid_till, days_left: daysLeft };
      });
      return {
        columns: [{ key: "patient", label: "Patient" }, { key: "phone", label: "Phone" }, { key: "pkg", label: "Package" }, { key: "left", label: "Sessions left", type: "int" }, { key: "valid_till", label: "Valid till", type: "date" }, { key: "days_left", label: "Days left", type: "int" }],
        rows,
      };
    },
  },
  {
    key: "cl-conversion",
    group: "Clinical",
    title: "Consultation → procedure conversion",
    description: "Consulted patients who had a treatment or bought a service / package within 30 days, by doctor.",
    perm: ["clinical", "view"],
    run: async (c) => {
      const t = ts(c);
      const { data: cons } = await c.supabase.from("consultations").select("patient_id, created_at, doctor:staff_profiles!consultations_doctor_id_fkey(full_name)").in("branch_id", c.branchIds).gte("created_at", t.gte).lt("created_at", t.lt).limit(10000);
      const ids = [...new Set((cons ?? []).map((x) => x.patient_id))];
      const until = zonedToUtcIso(addDays(c.to, 31), 0, TZ);
      const [{ data: trs }, { data: lines }] = ids.length
        ? await Promise.all([
            c.supabase.from("treatment_records").select("patient_id, performed_at").in("patient_id", ids).gte("performed_at", t.gte).lt("performed_at", until).limit(20000),
            c.supabase.from("invoice_items").select("kind, invoices!inner(patient_id, invoice_date, status)").in("invoices.patient_id", ids).in("kind", ["service", "package"]).neq("invoices.status", "void").gte("invoices.invoice_date", c.from).lte("invoices.invoice_date", addDays(c.to, 31)).limit(20000),
          ])
        : [{ data: [] }, { data: [] }];
      const converted = (pid: string, at: string) => {
        const start = at;
        const end = new Date(new Date(at).getTime() + 30 * 86400000).toISOString();
        return (trs ?? []).some((r) => r.patient_id === pid && r.performed_at >= start && r.performed_at <= end) || (lines ?? []).some((l) => {
          const i = l.invoices as unknown as { patient_id: string; invoice_date: string };
          return i.patient_id === pid && i.invoice_date >= localDate(start) && i.invoice_date <= localDate(end);
        });
      };
      const m = groupBy(cons ?? [], (x) => nm(x.doctor), (acc, x) => {
        inc(acc, "n");
        if (converted(x.patient_id, x.created_at)) inc(acc, "won");
      });
      const rows = [...m].map(([k, v]) => ({ doctor: k, consults: v.n ?? 0, converted: v.won ?? 0, rate: pct(v.won ?? 0, v.n ?? 0) })).sort((a, b) => b.consults - a.consults);
      const tot = sumRows(rows, ["consults", "converted"], "doctor");
      return { columns: [{ key: "doctor", label: "Doctor" }, { key: "consults", label: "Consultations", type: "int" }, { key: "converted", label: "Converted", type: "int" }, { key: "rate", label: "Conversion", type: "pct" }], rows, totals: { ...tot, rate: pct(Number(tot.converted), Number(tot.consults)) } };
    },
  },
];

// ───────────────────────── Enquiries ─────────────────────────

async function enquiries(c: ReportCtx) {
  const t = ts(c);
  const { data } = await c.supabase.from("enquiries").select("id, branch_id, source, status, lost_reason, next_follow_up, counsellor:staff_profiles!enquiries_counsellor_id_fkey(full_name), quotations(total_paise, status)").in("branch_id", c.branchIds).gte("created_at", t.gte).lt("created_at", t.lt).limit(20000);
  return data ?? [];
}
const SOURCE: Record<string, string> = { walk_in: "Walk-in", call: "Phone call", whatsapp: "WhatsApp", instagram: "Instagram", facebook: "Facebook", google: "Google", website: "Website", referral: "Referral", doctor: "Doctor", other: "Other" };
const ENQUIRY_REPORTS: ReportDef[] = [
  {
    key: "enq-conversion",
    group: "Enquiries",
    title: "Pipeline conversion by source",
    description: "Enquiries received in the period and what became of them.",
    perm: ["enquiries", "view"],
    run: async (c) => {
      const m = groupBy(await enquiries(c), (e) => SOURCE[e.source] ?? e.source, (acc, e) => {
        inc(acc, "n");
        inc(acc, e.status === "won" ? "won" : e.status === "lost" ? "lost" : "open");
      });
      const rows = [...m].map(([k, v]) => ({ source: k, enquiries: v.n ?? 0, open: v.open ?? 0, won: v.won ?? 0, lost: v.lost ?? 0, conversion: pct(v.won ?? 0, (v.won ?? 0) + (v.lost ?? 0)) })).sort((a, b) => b.enquiries - a.enquiries);
      const tot = sumRows(rows, ["enquiries", "open", "won", "lost"], "source");
      return {
        columns: [{ key: "source", label: "Source" }, { key: "enquiries", label: "Enquiries", type: "int" }, { key: "open", label: "Open", type: "int" }, { key: "won", label: "Won", type: "int" }, { key: "lost", label: "Lost", type: "int" }, { key: "conversion", label: "Won of closed", type: "pct" }],
        rows,
        totals: { ...tot, conversion: pct(Number(tot.won), Number(tot.won) + Number(tot.lost)) },
      };
    },
  },
  {
    key: "enq-counsellor",
    group: "Enquiries",
    title: "Counsellor performance",
    description: "Enquiries handled, won, quoted value and overdue follow-ups per counsellor.",
    perm: ["enquiries", "view"],
    run: async (c) => {
      const today = new Date().toLocaleDateString("en-CA", { timeZone: TZ });
      const m = groupBy(await enquiries(c), (e) => nm(e.counsellor) === "—" ? "Unassigned" : nm(e.counsellor), (acc, e) => {
        inc(acc, "n");
        if (e.status === "won") inc(acc, "won");
        if (e.status === "lost") inc(acc, "lost");
        if (!["won", "lost"].includes(e.status) && e.next_follow_up && e.next_follow_up < today) inc(acc, "overdue");
        const qs = ((e.quotations ?? []) as { total_paise: number; status: string }[]).filter((q) => q.status !== "superseded");
        inc(acc, "quoted", qs.reduce((s, q) => s + q.total_paise, 0));
        inc(acc, "wonval", qs.filter((q) => ["accepted", "converted"].includes(q.status)).reduce((s, q) => s + q.total_paise, 0));
      });
      const rows = [...m].map(([k, v]) => ({ counsellor: k, enquiries: v.n ?? 0, won: v.won ?? 0, lost: v.lost ?? 0, conversion: pct(v.won ?? 0, (v.won ?? 0) + (v.lost ?? 0)), quoted: v.quoted ?? 0, won_value: v.wonval ?? 0, overdue: v.overdue ?? 0 })).sort((a, b) => b.enquiries - a.enquiries);
      return {
        columns: [
          { key: "counsellor", label: "Counsellor" },
          { key: "enquiries", label: "Enquiries", type: "int" },
          { key: "won", label: "Won", type: "int" },
          { key: "lost", label: "Lost", type: "int" },
          { key: "conversion", label: "Won of closed", type: "pct" },
          { key: "quoted", label: "Quoted value", type: "inr" },
          { key: "won_value", label: "Accepted value", type: "inr" },
          { key: "overdue", label: "Overdue follow-ups", type: "int" },
        ],
        rows,
      };
    },
  },
  {
    key: "enq-lost",
    group: "Enquiries",
    title: "Lost reasons",
    description: "Why enquiries in the period were lost.",
    perm: ["enquiries", "view"],
    run: async (c) => {
      const lost = (await enquiries(c)).filter((e) => e.status === "lost");
      const m = groupBy(lost, (e) => e.lost_reason ?? "Not recorded", (acc) => inc(acc, "n"));
      const rows = [...m].map(([k, v]) => ({ reason: k, enquiries: v.n ?? 0, share: pct(v.n ?? 0, lost.length) })).sort((a, b) => b.enquiries - a.enquiries);
      return { columns: [{ key: "reason", label: "Reason" }, { key: "enquiries", label: "Enquiries", type: "int" }, { key: "share", label: "Share", type: "pct" }], rows };
    },
  },
];

// ───────────────────────── Stock ─────────────────────────

const STOCK_REPORTS: ReportDef[] = [
  {
    key: "st-valuation",
    group: "Stock",
    title: "Stock valuation",
    description: "Units on hand and value at cost today, per product and branch.",
    perm: ["pharmacy", "view"],
    snapshot: true,
    run: async (c) => {
      const { data } = await c.supabase.from("stock_levels").select("branch_id, on_hand, expired_qty, value_paise, products(name, unit)").in("branch_id", c.branchIds).limit(20000);
      const bn = new Map(c.branches.map((b) => [b.id, b.code]));
      const rows = (data ?? [])
        .filter((r) => Number(r.on_hand) !== 0)
        .map((r) => {
          const p = r.products as { name: string; unit: string } | null;
          return { product: p?.name ?? "—", branch: bn.get(r.branch_id!) ?? "", on_hand: Number(r.on_hand), unit: p?.unit ?? "", expired: Number(r.expired_qty ?? 0), value: Math.round(Number(r.value_paise ?? 0)) };
        })
        .sort((a, b) => b.value - a.value);
      return { columns: [{ key: "product", label: "Product" }, { key: "branch", label: "Branch" }, { key: "on_hand", label: "On hand", type: "num" }, { key: "unit", label: "Unit" }, { key: "expired", label: "Expired (in stock)", type: "num" }, { key: "value", label: "Value at cost", type: "inr" }], rows, totals: sumRows(rows, ["value"], "product") };
    },
  },
  {
    key: "st-movement",
    group: "Stock",
    title: "Stock movement",
    description: "Units in and out per product by movement type.",
    perm: ["pharmacy", "view"],
    run: async (c) => {
      const t = ts(c);
      const { data } = await c.supabase.from("stock_ledger").select("movement, qty, unit_cost_paise, products(name)").in("branch_id", c.branchIds).gte("created_at", t.gte).lt("created_at", t.lt).limit(50000);
      const moves = ["opening", "purchase", "transfer_in", "sale", "sale_return", "consumption", "internal_issue", "transfer_out", "writeoff", "adjustment"];
      const m = groupBy(data ?? [], (r) => (r.products as { name: string } | null)?.name ?? "—", (acc, r) => {
        inc(acc, r.movement, Number(r.qty));
        inc(acc, "net", Number(r.qty));
      });
      const used = moves.filter((mv) => [...m.values()].some((v) => v[mv]));
      const rows = [...m].map(([k, v]) => ({ product: k, ...Object.fromEntries(used.map((mv) => [mv, v[mv] ?? 0])), net: v.net ?? 0 })).sort((a, b) => String(a.product).localeCompare(String(b.product)));
      return { columns: [{ key: "product", label: "Product" }, ...used.map((mv) => ({ key: mv, label: label(mv), type: "num" as const })), { key: "net", label: "Net change", type: "num" }], rows };
    },
  },
  {
    key: "st-consumption",
    group: "Stock",
    title: "Consumption by staff",
    description: "Consumables used in treatments and issued to staff, by person and product.",
    perm: ["pharmacy", "view"],
    run: async (c) => {
      const t = ts(c);
      const { data } = await c.supabase.from("stock_ledger").select("movement, qty, unit_cost_paise, products(name, unit), staff_profiles(full_name)").in("branch_id", c.branchIds).in("movement", ["consumption", "internal_issue"]).gte("created_at", t.gte).lt("created_at", t.lt).limit(50000);
      const m = groupBy(data ?? [], (r) => `${nm(r.staff_profiles)}|${(r.products as { name: string } | null)?.name ?? "—"}|${(r.products as { unit: string } | null)?.unit ?? ""}`, (acc, r) => {
        inc(acc, "qty", -Number(r.qty));
        inc(acc, "cost", -Number(r.qty) * Number(r.unit_cost_paise ?? 0));
      });
      const rows = [...m].map(([k, v]) => {
        const [person, product, unit] = k.split("|");
        return { person: person!, product: product!, qty: Math.round((v.qty ?? 0) * 100) / 100, unit: unit!, cost: Math.round(v.cost ?? 0) };
      }).sort((a, b) => a.person.localeCompare(b.person) || b.cost - a.cost);
      return { columns: [{ key: "person", label: "Recorded by" }, { key: "product", label: "Product" }, { key: "qty", label: "Used", type: "num" }, { key: "unit", label: "Unit" }, { key: "cost", label: "Cost", type: "inr" }], rows, totals: sumRows(rows, ["cost"], "person") };
    },
  },
  {
    key: "st-expiry",
    group: "Stock",
    title: "Expiry list",
    description: "Batches in stock that are expired or expire within 90 days.",
    perm: ["pharmacy", "view"],
    snapshot: true,
    run: async (c) => {
      const until = addDays(new Date().toLocaleDateString("en-CA", { timeZone: TZ }), 90);
      const { data } = await c.supabase.from("product_batches").select("branch_id, batch_no, expiry, qty_on_hand, cost_paise, products(name, unit)").in("branch_id", c.branchIds).gt("qty_on_hand", 0).lte("expiry", until).order("expiry").limit(5000);
      const bn = new Map(c.branches.map((b) => [b.id, b.code]));
      const rows = (data ?? []).map((b) => ({ product: (b.products as { name: string } | null)?.name ?? "—", branch: bn.get(b.branch_id) ?? "", batch: b.batch_no, expiry: b.expiry, qty: Number(b.qty_on_hand), value: Math.round(Number(b.qty_on_hand) * b.cost_paise) }));
      return { columns: [{ key: "expiry", label: "Expiry", type: "date" }, { key: "product", label: "Product" }, { key: "branch", label: "Branch" }, { key: "batch", label: "Batch" }, { key: "qty", label: "Qty", type: "num" }, { key: "value", label: "Value at cost", type: "inr" }], rows, totals: sumRows(rows, ["value"], "expiry") };
    },
  },
  {
    key: "st-transfers",
    group: "Stock",
    title: "Transfer register",
    description: "Inter-branch stock transfers requested in the period.",
    perm: ["pharmacy", "view"],
    run: async (c) => {
      const t = ts(c);
      const { data } = await c.supabase.from("stock_transfers").select("number, status, from_branch_id, to_branch_id, requested_at, dispatched_at, received_at, stock_transfer_items(qty)").or(`from_branch_id.in.(${c.branchIds.join(",")}),to_branch_id.in.(${c.branchIds.join(",")})`).gte("requested_at", t.gte).lt("requested_at", t.lt).order("requested_at").limit(5000);
      const bn = new Map(c.branches.map((b) => [b.id, b.code]));
      const rows = (data ?? []).map((x) => ({ number: x.number, from: bn.get(x.from_branch_id) ?? "", to: bn.get(x.to_branch_id) ?? "", requested: localDate(x.requested_at), dispatched: x.dispatched_at ? localDate(x.dispatched_at) : "", received: x.received_at ? localDate(x.received_at) : "", lines: (x.stock_transfer_items ?? []).length, status: label(x.status) }));
      return { columns: [{ key: "number", label: "Transfer" }, { key: "from", label: "From" }, { key: "to", label: "To" }, { key: "requested", label: "Requested", type: "date" }, { key: "dispatched", label: "Dispatched", type: "date" }, { key: "received", label: "Received", type: "date" }, { key: "lines", label: "Items", type: "int" }, { key: "status", label: "Status" }], rows };
    },
  },
  {
    key: "st-purchases",
    group: "Stock",
    title: "Vendor purchase register",
    description: "Purchase orders raised in the period, by vendor.",
    perm: ["pharmacy", "view"],
    run: async (c) => {
      const { data } = await c.supabase.from("purchase_orders").select("number, order_date, status, total_paise, branch_id, vendors(name)").in("branch_id", c.branchIds).gte("order_date", c.from).lte("order_date", c.to).order("order_date").limit(5000);
      const bn = new Map(c.branches.map((b) => [b.id, b.code]));
      const rows = (data ?? []).map((p) => ({ date: p.order_date, number: p.number, vendor: (p.vendors as { name: string } | null)?.name ?? "—", branch: bn.get(p.branch_id) ?? "", status: label(p.status), total: p.total_paise }));
      return { columns: [{ key: "date", label: "Date", type: "date" }, { key: "number", label: "PO" }, { key: "vendor", label: "Vendor" }, { key: "branch", label: "Branch" }, { key: "status", label: "Status" }, { key: "total", label: "Value", type: "inr" }], rows, totals: sumRows(rows, ["total"], "date") };
    },
  },
];

// ───────────────────────── Staff & feedback ─────────────────────────

const STAFF_REPORTS: ReportDef[] = [
  {
    key: "sf-commissions",
    group: "Staff",
    title: "Incentives accrued & paid",
    description: "Incentive entries earned in the period per person.",
    perm: ["commissions", "view"],
    run: async (c) => {
      const { data } = await c.supabase.from("commission_entries").select("amount_paise, status, reversal_of, staff_profiles(full_name)").in("branch_id", c.branchIds).gte("earned_on", c.from).lte("earned_on", c.to).limit(50000);
      const m = groupBy(data ?? [], (e) => nm(e.staff_profiles), (acc, e) => {
        if (e.status === "reversed") return inc(acc, "reversed", e.amount_paise);
        inc(acc, "earned", e.amount_paise);
        if (e.status === "paid") inc(acc, "paid", e.amount_paise);
        else inc(acc, "due", e.amount_paise);
      });
      const rows = [...m].map(([k, v]) => ({ person: k, earned: v.earned ?? 0, paid: v.paid ?? 0, due: v.due ?? 0, reversed: v.reversed ?? 0 })).sort((a, b) => b.earned - a.earned);
      return { columns: [{ key: "person", label: "Staff" }, { key: "earned", label: "Earned", type: "inr" }, { key: "paid", label: "Paid", type: "inr" }, { key: "due", label: "Not yet paid", type: "inr" }, { key: "reversed", label: "Cancelled (void invoices)", type: "inr" }], rows, totals: sumRows(rows, ["earned", "paid", "due", "reversed"], "person") };
    },
  },
  {
    key: "sf-targets",
    group: "Staff",
    title: "Target vs achievement",
    description: "Monthly targets for the month of the end date.",
    perm: ["commissions", "view"],
    run: async (c) => {
      const month = c.to.slice(0, 7);
      const [{ data: targets }, ach] = await Promise.all([c.supabase.from("staff_targets").select("metric, target_paise, staff_profiles!staff_targets_staff_id_fkey(full_name), staff_id").eq("month", `${month}-01`), achievements(month, c.branchIds)]);
      const rows = (targets ?? []).map((t) => {
        const a = (t.metric === "sales" ? ach.sales : ach.performed).get(t.staff_id) ?? 0;
        return { person: nm(t.staff_profiles), metric: t.metric === "sales" ? "Sales" : "Performed", target: t.target_paise, achieved: a, pct: pct(a, t.target_paise) };
      });
      return { columns: [{ key: "person", label: "Staff" }, { key: "metric", label: "Target on" }, { key: "target", label: "Target", type: "inr" }, { key: "achieved", label: "Achieved", type: "inr" }, { key: "pct", label: "Achievement", type: "pct" }], rows, note: `Month: ${month}` };
    },
  },
  {
    key: "fb-ratings",
    group: "Feedback",
    title: "Ratings trend",
    description: "Feedback responses and scores by month.",
    perm: ["operations", "view"],
    run: async (c) => {
      const t = ts(c);
      const { data } = await c.supabase.from("patient_feedback").select("rating, would_recommend, created_at, review_requested_at").in("branch_id", c.branchIds).gte("created_at", t.gte).lt("created_at", t.lt).limit(20000);
      const m = groupBy(data ?? [], (f) => localDate(f.created_at).slice(0, 7), (acc, f) => {
        inc(acc, "n");
        inc(acc, "sum", f.rating);
        if (f.rating >= 4) inc(acc, "promoters");
        if (f.rating <= 2) inc(acc, "detractors");
        if (f.would_recommend) inc(acc, "rec");
        if (f.review_requested_at) inc(acc, "asked");
      });
      const rows = [...m].map(([k, v]) => ({ month: k, responses: v.n ?? 0, avg: Math.round(((v.sum ?? 0) / (v.n ?? 1)) * 10) / 10, happy: pct(v.promoters ?? 0, v.n ?? 0), unhappy: pct(v.detractors ?? 0, v.n ?? 0), recommend: pct(v.rec ?? 0, v.n ?? 0), reviews: v.asked ?? 0 })).sort((a, b) => a.month.localeCompare(b.month));
      return {
        columns: [
          { key: "month", label: "Month" },
          { key: "responses", label: "Responses", type: "int" },
          { key: "avg", label: "Average", type: "num" },
          { key: "happy", label: "4–5 stars", type: "pct" },
          { key: "unhappy", label: "1–2 stars", type: "pct" },
          { key: "recommend", label: "Would recommend", type: "pct" },
          { key: "reviews", label: "Google reviews asked", type: "int" },
        ],
        rows,
      };
    },
  },
];

// ───────────────────────── Cross-branch (super admin) ─────────────────────────

const CROSS_BRANCH: ReportDef = {
  key: "x-branch",
  group: "Cross-branch",
  title: "Branch comparison",
  description: "Key figures side by side for every branch.",
  perm: ["reports", "view"],
  superOnly: true,
  run: async (c) => {
    const [appts, inv, enq] = await Promise.all([appointments(c), invoices(c), enquiries(c)]);
    const t = ts(c);
    const [{ data: pays }, { data: fb }, { data: pts }] = await Promise.all([
      c.supabase.from("payments").select("branch_id, amount_paise").in("branch_id", c.branchIds).eq("status", "completed").gte("received_at", t.gte).lt("received_at", t.lt).limit(50000),
      c.supabase.from("patient_feedback").select("branch_id, rating").in("branch_id", c.branchIds).gte("created_at", t.gte).lt("created_at", t.lt).limit(20000),
      c.supabase.from("patients").select("registered_branch_id").in("registered_branch_id", c.branchIds).gte("created_at", t.gte).lt("created_at", t.lt).limit(50000),
    ]);
    const rows = c.branches
      .filter((b) => c.branchIds.includes(b.id))
      .map((b) => {
        const a = appts.filter((x) => x.branch_id === b.id);
        const f = (fb ?? []).filter((x) => x.branch_id === b.id);
        const e = enq.filter((x) => x.branch_id === b.id);
        return {
          branch: b.name,
          visits: a.filter((x) => x.status === "completed").length,
          noshow: pct(a.filter((x) => x.status === "no_show").length, a.length),
          new_patients: (pts ?? []).filter((p) => p.registered_branch_id === b.id).length,
          billed: inv.filter((i) => i.branch_id === b.id).reduce((s, i) => s + i.total_paise, 0),
          collected: (pays ?? []).filter((p) => p.branch_id === b.id).reduce((s, p) => s + p.amount_paise, 0),
          enquiries: e.length,
          feedback: f.length ? Math.round((f.reduce((s, x) => s + x.rating, 0) / f.length) * 10) / 10 : null,
        };
      });
    return {
      columns: [
        { key: "branch", label: "Branch" },
        { key: "visits", label: "Completed visits", type: "int" },
        { key: "noshow", label: "No-show %", type: "pct" },
        { key: "new_patients", label: "New patients", type: "int" },
        { key: "billed", label: "Billed", type: "inr" },
        { key: "collected", label: "Collected", type: "inr" },
        { key: "enquiries", label: "Enquiries", type: "int" },
        { key: "feedback", label: "Avg feedback", type: "num" },
      ],
      rows,
      totals: sumRows(rows, ["visits", "new_patients", "billed", "collected", "enquiries"], "branch"),
    };
  },
};

export const REPORTS: ReportDef[] = [...APPOINTMENT_REPORTS, ...REVENUE_REPORTS, ...PATIENT_REPORTS, ...CLINICAL_REPORTS, ...ENQUIRY_REPORTS, ...STOCK_REPORTS, ...STAFF_REPORTS, CROSS_BRANCH];
export const reportByKey = (key: string) => REPORTS.find((r) => r.key === key);

/** CSV for Excel: UTF-8 BOM, amounts in rupees. */
export function toCsv(r: ReportResult) {
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const val = (c: Col, v: Row[string]) => (c.type === "inr" && typeof v === "number" ? (v / 100).toFixed(2) : v);
  const lines = [r.columns.map((c) => esc(c.type === "inr" ? `${c.label} (₹)` : c.label)).join(",")];
  for (const row of [...r.rows, ...(r.totals ? [r.totals] : [])]) lines.push(r.columns.map((c) => esc(val(c, row[c.key] ?? null))).join(","));
  return "﻿" + lines.join("\r\n");
}
