import type { Metadata } from "next";
import { MadhaavLogo, PoweredByMayur } from "@/components/brand/madhaav";
import { Card } from "@/components/ui/card";
import { CancelVisitButton, SlotPicker } from "@/components/portal/widgets";
import { fmtWhen } from "@/lib/portal";
import { portalDays, resolveLinkToken } from "@/lib/portal-booking";

export const metadata: Metadata = { title: { absolute: "Change your visit · Madhaav Aesthetic" }, robots: { index: false } };
export const dynamic = "force-dynamic";

/** Self-reschedule link (sent by the clinic): move or cancel one visit without signing in. */
export default async function SelfReschedulePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const a = await resolveLinkToken(token);
  const branch = a?.branches as { name: string; timezone: string; phone: string | null } | null;
  const live = a && ["scheduled", "confirmed"].includes(a.status) && new Date(a.starts_at).getTime() > Date.now();
  const days = live ? await portalDays({ branchId: a.branch_id, durationMinutes: Math.round((new Date(a.ends_at).getTime() - new Date(a.starts_at).getTime()) / 60000), staffId: a.staff_id, excludeAppointmentId: a.id }) : [];
  const w = a ? fmtWhen(a.starts_at, branch?.timezone) : null;
  return (
    <main className="theme-madhaav min-h-screen bg-shell px-4 py-8 text-text">
      <div className="mx-auto flex max-w-lg flex-col gap-5">
        <MadhaavLogo priority className="w-40" />
        {!live || !a || !w ? (
          <Card className="p-6 text-sm">This link has expired or the visit can no longer be changed online. Please call the clinic.</Card>
        ) : (
          <>
            <Card className="p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">Your visit</p>
              <p className="mt-1 text-lg font-semibold">
                {w.day} · {w.time}
              </p>
              <p className="text-sm text-text-muted">
                {((a.appointment_services ?? []) as { services: { name: string } | null }[]).map((s) => s.services?.name).filter(Boolean).join(", ") || "Appointment"} · {branch?.name}
                {a.ref ? ` · ${a.ref}` : ""}
              </p>
              <p className="mt-1 text-sm">{(a.patients as { full_name: string } | null)?.full_name}</p>
              <div className="mt-3">
                <CancelVisitButton token={token} />
              </div>
            </Card>
            <Card className="p-5">
              <h1 className="mb-3 text-base font-semibold">Pick a new time</h1>
              <SlotPicker days={days} mode="token" token={token} />
            </Card>
          </>
        )}
      </div>
    </main>
  );
}
