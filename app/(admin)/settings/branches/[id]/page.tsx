import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { X } from "lucide-react";
import { buttonClass, iconButtonClass } from "@/components/ui/button";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { can, requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";
import { addHoliday, addRoom, removeHoliday, saveHours, setRoomActive, updateBranch } from "../../actions";
import { BranchDetailsForm, HoursForm, type DayHours } from "../../forms";

export const metadata: Metadata = { title: "Branch settings" };

const SPACE_TYPES = [
  { value: "consultation", label: "Consultation" },
  { value: "counselling", label: "Counselling" },
  { value: "procedure", label: "Procedure" },
  { value: "laser", label: "Laser" },
  { value: "ot", label: "Operation theatre" },
  { value: "other", label: "Other" },
];

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : "");

export default async function BranchSettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("settings", "view");
  const { id } = await params;
  if (!ctx.branches.some((b) => b.id === id)) notFound();
  const editable = can(ctx, "settings", "edit");

  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const [{ data: branch }, { data: hours }, { data: breaks }, { data: rooms }, { data: holidays }] = await Promise.all([
    supabase.from("branches").select("*").eq("id", id).maybeSingle(),
    supabase.from("working_hours").select("*").eq("branch_id", id),
    supabase.from("working_hour_breaks").select("*").eq("branch_id", id).order("starts_at"),
    supabase.from("rooms").select("*").eq("branch_id", id).order("is_active", { ascending: false }).order("name"),
    supabase.from("holidays").select("*").eq("branch_id", id).gte("date", today).order("date"),
  ]);
  if (!branch) notFound();

  const a = (branch.address ?? {}) as Record<string, string | undefined>;
  const week: DayHours[] = Array.from({ length: 7 }, (_, day) => {
    const h = hours?.find((x) => x.weekday === day);
    const b = breaks?.find((x) => x.weekday === day);
    return {
      closed: h?.is_closed ?? false,
      opens: hhmm(h?.opens_at ?? "10:00"),
      closes: hhmm(h?.closes_at ?? "20:00"),
      breakStart: hhmm(b?.starts_at ?? null),
      breakEnd: hhmm(b?.ends_at ?? null),
    };
  });

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader eyebrow={`Branch ${branch.code}`} title={branch.name} />

      <div className="flex flex-col gap-6">
        <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="text-sm">
            <p className="font-semibold text-text">Patient sign-up QR</p>
            <p className="text-text-muted">Print and keep at reception. Walk-ins scan it, create their account, fill their health history and book on their own phone.</p>
          </div>
          <Link href={`/settings/branches/${branch.id}/poster`} className={buttonClass("secondary", "sm")}>
            Open printable poster
          </Link>
        </Card>
        <Card>
          <CardHeader title="Details" />
          {editable ? (
            <BranchDetailsForm
              action={updateBranch.bind(null, branch.id)}
              initial={{
                name: branch.name,
                gstin: branch.gstin ?? "",
                phone: branch.phone?.replace(/^\+91/, "") ?? "",
                email: branch.email ?? "",
                invoice_prefix: branch.invoice_prefix,
                line1: a.line1 ?? "",
                locality: a.locality ?? "",
                city: a.city ?? "",
                state: a.state ?? "",
                postal_code: a.postal_code ?? "",
              }}
            />
          ) : (
            <p className="p-5 text-sm text-text-muted">You can view but not edit this branch.</p>
          )}
        </Card>

        <Card>
          <CardHeader title="Opening hours" eyebrow="Weekly timetable" />
          {editable ? <HoursForm action={saveHours.bind(null, branch.id)} initial={week} /> : <p className="p-5 text-sm text-text-muted">View only.</p>}
        </Card>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Rooms" eyebrow={`${rooms?.filter((r) => r.is_active).length ?? 0} active`} />
            <ul className="divide-y divide-border">
              {(rooms ?? []).map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span className={r.is_active ? "text-text" : "text-text-muted line-through"}>
                    {r.name} <Badge className="ml-1">{SPACE_TYPES.find((s) => s.value === r.space_type)?.label ?? r.space_type}</Badge>
                  </span>
                  {editable && (
                    <form action={setRoomActive.bind(null, branch.id, r.id, !r.is_active)}>
                      <button type="submit" className={buttonClass("ghost", "sm")}>
                        {r.is_active ? "Deactivate" : "Reactivate"}
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
            {editable && (
              <form action={addRoom.bind(null, branch.id)} className="flex flex-wrap gap-2 border-t border-border p-4">
                <Input name="name" placeholder="New room name" aria-label="Room name" className="min-w-40 flex-1" />
                <Select name="space_type" aria-label="Room type" className="w-40" defaultValue="procedure">
                  {SPACE_TYPES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </Select>
                <button type="submit" className={buttonClass("secondary")}>
                  Add room
                </button>
              </form>
            )}
          </Card>

          <Card>
            <CardHeader title="Holidays & closures" eyebrow="Upcoming" />
            {holidays && holidays.length > 0 ? (
              <ul className="divide-y divide-border">
                {holidays.map((h) => (
                  <li key={h.id} className="flex items-center justify-between px-5 py-3 text-sm">
                    <span>
                      <span className="font-semibold">{formatDate(h.date)}</span> <span className="text-text-muted">· {h.label}</span>
                    </span>
                    {editable && (
                      <form action={removeHoliday.bind(null, branch.id, h.id)}>
                        <button type="submit" className={iconButtonClass()} title="Remove">
                          <X className="size-4" aria-hidden />
                          <span className="sr-only">Remove {h.label}</span>
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-4 text-sm text-text-muted">No upcoming closures.</p>
            )}
            {editable && (
              <form action={addHoliday.bind(null, branch.id)} className="flex flex-wrap gap-2 border-t border-border p-4">
                <Input type="date" name="date" aria-label="Date" className="w-44" min={today} />
                <Input name="label" placeholder="e.g. Diwali" aria-label="Reason" className="min-w-32 flex-1" />
                <button type="submit" className={buttonClass("secondary")}>
                  Add
                </button>
              </form>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
