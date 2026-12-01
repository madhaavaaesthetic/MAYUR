import { PortalSettingsForm } from "./portal-form";
import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Clock, MapPin, Phone } from "lucide-react";
import { Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { formatPhone, formatTime } from "@/lib/utils";
import { createBranch, saveBookingRules, saveHrRules } from "./actions";
import { BookingRulesForm, HrRulesForm, NewBranchForm } from "./forms";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const ctx = await requirePermission("settings", "view");
  const supabase = await createClient();
  const [{ data: branches }, { data: hours }, { data: breaks }, { data: settings }] = await Promise.all([
    supabase.from("branches").select("id, code, name, phone, gstin, address, is_active").order("name"),
    supabase.from("working_hours").select("branch_id, weekday, is_closed, opens_at, closes_at"),
    supabase.from("working_hour_breaks").select("branch_id, weekday, starts_at, ends_at"),
    supabase.from("settings").select("key, value").is("branch_id", null),
  ]);

  const accessible = new Set(ctx.branches.map((b) => b.id));
  const monday = (branchId: string) => {
    const h = hours?.find((x) => x.branch_id === branchId && x.weekday === 1);
    const b = breaks?.find((x) => x.branch_id === branchId && x.weekday === 1);
    if (!h) return "Hours not set";
    if (h.is_closed) return "Closed Mondays";
    return b
      ? `${formatTime(h.opens_at)}–${formatTime(b.starts_at)} & ${formatTime(b.ends_at)}–${formatTime(h.closes_at)}`
      : `${formatTime(h.opens_at)}–${formatTime(h.closes_at)}`;
  };
  const rules = Object.fromEntries((settings ?? []).filter((s) => typeof s.value === "number").map((s) => [s.key, s.value as number]));
  const flags = Object.fromEntries((settings ?? []).filter((s) => typeof s.value === "boolean").map((s) => [s.key, s.value as boolean]));

  return (
    <>
      <PageHeader
        eyebrow="Settings"
        title="Branches & rules"
        actions={
          <span className="flex gap-4">
            {ctx.isSuperAdmin && (
              <Link href="/settings/data-requests" className={buttonClass("secondary", "sm")}>
                Data requests (DPDP) →
              </Link>
            )}
            <Link href="/settings/consents" className={buttonClass("secondary", "sm")}>
              Consent forms →
            </Link>
          </span>
        }
      />

      <div className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {(branches ?? [])
          .filter((b) => accessible.has(b.id))
          .map((b) => {
            const a = (b.address ?? {}) as { line1?: string; locality?: string; city?: string; state?: string };
            return (
              <Link key={b.id} href={`/settings/branches/${b.id}`} className="group">
                <Card className="h-full p-5 transition-shadow group-hover:shadow-[var(--shadow-pop)]">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="eyebrow">{b.code}</p>
                      <h2 className="font-display text-xl text-text">{b.name}</h2>
                    </div>
                    {b.gstin ? <Badge tone="success">GSTIN set</Badge> : <Badge tone="warning">No GSTIN</Badge>}
                  </div>
                  <ul className="mt-4 flex flex-col gap-2 text-sm text-text-muted">
                    <li className="flex gap-2">
                      <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden />
                      {[a.line1, a.locality, a.city, a.state].filter(Boolean).join(", ") || "Address not set"}
                    </li>
                    <li className="flex gap-2">
                      <Phone className="mt-0.5 size-4 shrink-0" aria-hidden />
                      {formatPhone(b.phone)}
                    </li>
                    <li className="flex gap-2">
                      <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
                      Mon: {monday(b.id)}
                    </li>
                  </ul>
                </Card>
              </Link>
            );
          })}
      </div>

      {ctx.isSuperAdmin && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader eyebrow="Super admin" title="Booking rules" />
            <BookingRulesForm action={saveBookingRules} initial={rules} flags={flags} />
          </Card>
          <Card className="self-start">
            <CardHeader eyebrow="Super admin" title="HR rules" />
            <HrRulesForm action={saveHrRules} initial={rules} prorate={flags["hr.leave_prorate_joiners"] ?? true} />
          </Card>
          <Card className="self-start">
            <CardHeader eyebrow="Super admin" title="Patient portal" />
            <PortalSettingsForm
              initial={{
                rescheduleHours: typeof rules["portal.reschedule_min_hours"] === "number" ? rules["portal.reschedule_min_hours"] : 12,
                cancelHours: typeof rules["portal.cancel_min_hours"] === "number" ? rules["portal.cancel_min_hours"] : 12,
                advanceRupees: (typeof rules["portal.advance_paise"] === "number" ? rules["portal.advance_paise"] : 0) / 100,
                shopEnabled: flags["shop.enabled"] ?? true,
              }}
            />
          </Card>
          <Card className="self-start">
            <CardHeader eyebrow="Super admin" title="Add a branch" />
            <NewBranchForm action={createBranch} />
            <p className="px-5 pb-5 text-xs text-text-muted">
              The new branch copies your home branch&apos;s timetable; adjust it on the branch page.
            </p>
          </Card>
        </div>
      )}
    </>
  );
}
