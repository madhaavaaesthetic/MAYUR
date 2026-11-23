import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Check } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { SlotPicker } from "@/components/portal/widgets";
import { formatINR } from "@/lib/money";
import { portalSettings, requirePatient } from "@/lib/portal";
import { portalDays } from "@/lib/portal-booking";
import { branchProviders } from "@/lib/scheduling";
import { createAdminClient } from "@/lib/supabase/admin";
import { cn } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Book a visit" };

const uuid = /^[0-9a-f-]{36}$/i;

/** PRD §6.15 booking: clinic → service → doctor (or anyone free) → day and time → confirm. */
export default async function BookPage({ searchParams }: { searchParams: Promise<{ branch?: string; service?: string; staff?: string; welcome?: string }> }) {
  const sp = await searchParams;
  const me = await requirePatient();
  const db = createAdminClient();
  const { data: branches } = await db.from("branches").select("id, name, code, address").eq("business_id", me.patient.business_id).eq("is_active", true).order("name");
  const branch = (branches ?? []).find((b) => b.id === sp.branch) ?? ((branches ?? []).length === 1 ? branches![0] : null);

  const { data: services } = branch
    ? await db
        .from("services")
        .select("id, code, name, duration_minutes, requires_staff_role, preparation, service_branch_prices!inner(price_paise, is_available, branch_id)")
        .eq("business_id", me.patient.business_id)
        .eq("is_active", true)
        .eq("portal_bookable", true)
        .eq("service_branch_prices.branch_id", branch.id)
        .eq("service_branch_prices.is_available", true)
        .order("name")
    : { data: null };
  const service = (services ?? []).find((s) => s.id === sp.service) ?? null;
  const providers = branch && service ? (await branchProviders(branch.id, db)).filter((p) => !service.requires_staff_role || p.roleKey === service.requires_staff_role || p.roleKey === "super_admin") : [];
  const staffChosen = sp.staff === "any" ? null : providers.find((p) => p.id === sp.staff) ?? undefined;
  const ready = branch && service && staffChosen !== undefined;
  const days = ready ? await portalDays({ branchId: branch.id, durationMinutes: service.duration_minutes, staffId: staffChosen?.id ?? null, consult: service.code === "CONSULT" }) : [];
  const { advancePaise } = await portalSettings(me.patient.business_id);
  const q = (o: Record<string, string | undefined>) => "/p/book?" + Object.entries(o).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join("&");
  const price = (s: NonNullable<typeof services>[number]) => (s.service_branch_prices as unknown as { price_paise: number }[])[0]?.price_paise ?? 0;

  // A finished step folds to one line ("Clinic · Berhampur · Change") so the next choice is in view.
  const Step = ({ n, title, done, changeHref, note, children }: { n: number; title: string; done?: string; changeHref?: string; note?: React.ReactNode; children?: React.ReactNode }) => (
    <Card>
      <div className="flex items-center gap-3 px-5 py-3">
        <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", done ? "bg-status-completed text-white" : "bg-primary text-white")}>{done ? <Check className="size-3.5" aria-hidden /> : n}</span>
        <h2 className="text-sm font-semibold">{title}</h2>
        {done && <span className="min-w-0 flex-1 truncate text-right text-sm text-text">{done}</span>}
        {done && changeHref && (
          <Link href={changeHref} className={buttonClass("secondary", "sm", "shrink-0")}>
            Change
          </Link>
        )}
      </div>
      {note && <div className="px-5 pb-3">{note}</div>}
      {children && !(done && changeHref) && <div className="border-t border-border px-5 py-4">{children}</div>}
    </Card>
  );

  return (
    <>
      {sp.welcome === "1" && (
        <div role="status" className="rounded-[var(--radius-card)] bg-peacock-gradient p-5 text-white">
          <p className="font-display text-xl">Welcome to Madhaav Aesthetic, {me.patient.full_name.split(" ")[0]}!</p>
          <p className="mt-1 text-sm text-white/90">
            Your account is ready{me.patient.code ? <> (patient ID <span className="font-mono">{me.patient.code}</span>)</> : null}. Pick a time for your visit below. If you are already at the clinic, let the reception know you have signed up.
          </p>
        </div>
      )}
      <h1 className="font-display text-2xl">Book a visit</h1>
      {me.profiles.length > 1 && <p className="-mt-3 text-sm text-text-muted">Booking for {me.patient.full_name}. Switch profile at the top to book for someone else.</p>}

      <Step n={1} title="Clinic" done={branch?.name} changeHref={(branches ?? []).length > 1 ? "/p/book" : undefined}>
        {!branch || (branches ?? []).length > 1 ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {(branches ?? []).map((b) => (
              <Link key={b.id} href={q({ branch: b.id })} className={cn("rounded-[var(--radius-control)] border px-4 py-3 text-sm hover:border-primary", b.id === branch?.id ? "border-primary bg-primary/5" : "border-border")}>
                <span className="font-semibold">{b.name}</span>
                {(b.address as { city?: string } | null)?.city && <span className="block text-xs text-text-muted">{(b.address as { city?: string }).city}</span>}
              </Link>
            ))}
          </div>
        ) : null}
      </Step>

      {branch && (
        <Step
          n={2}
          title="What for"
          done={service ? `${service.name} · ${formatINR(price(service))}` : undefined}
          changeHref={q({ branch: branch.id })}
          note={service?.preparation ? <p className="rounded-[var(--radius-control)] bg-shell px-3 py-2 text-xs text-text-muted">Before your visit: {service.preparation}</p> : null}
        >
          {(services ?? []).length ? (
            <ul className="flex flex-col gap-2">
              {(services ?? []).map((s) => (
                <li key={s.id}>
                  <Link href={q({ branch: branch.id, service: s.id })} className={cn("flex items-center justify-between gap-3 rounded-[var(--radius-control)] border px-4 py-3 text-sm hover:border-primary", s.id === service?.id ? "border-primary bg-primary/5" : "border-border")}>
                    <span>
                      <span className="font-semibold">{s.name}</span>
                      <span className="block text-xs text-text-muted">{s.duration_minutes} min</span>
                    </span>
                    <span className="tabular-nums">{price(s) ? formatINR(price(s)) : ""}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-text-muted">Online booking isn&apos;t open at this clinic yet. Please call to book.</p>
          )}
        </Step>
      )}

      {branch && service && (
        <Step n={3} title="Doctor" done={staffChosen === null ? "Anyone available" : staffChosen?.name} changeHref={q({ branch: branch.id, service: service.id })}>
          <div className="grid gap-2 sm:grid-cols-2">
            <Link href={q({ branch: branch.id, service: service.id, staff: "any" })} className={cn("rounded-[var(--radius-control)] border px-4 py-3 text-sm hover:border-primary", sp.staff === "any" ? "border-primary bg-primary/5" : "border-border")}>
              <span className="font-semibold">Anyone available</span>
              <span className="block text-xs text-text-muted">Most times to choose from</span>
            </Link>
            {providers.map((p) => (
              <Link key={p.id} href={q({ branch: branch.id, service: service.id, staff: p.id })} className={cn("rounded-[var(--radius-control)] border px-4 py-3 text-sm hover:border-primary", sp.staff === p.id ? "border-primary bg-primary/5" : "border-border")}>
                <span className="font-semibold">{p.name}</span>
                <span className="block text-xs text-text-muted">{p.specialization ?? (p.roleKey === "doctor" ? "Doctor" : "Therapist")}</span>
              </Link>
            ))}
          </div>
        </Step>
      )}

      {ready && (
        <Card>
          <CardHeader eyebrow="Step 4" title="Day and time" />
          <div className="px-5 pb-5">
            {advancePaise >= 100 && <p className="mb-3 text-xs text-text-muted">An advance of {formatINR(advancePaise)} is collected online to confirm the booking; it is adjusted in your bill.</p>}
            <SlotPicker days={days} mode="book" book={{ branchId: branch.id, serviceId: service.id, staffId: staffChosen?.id ?? null }} />
          </div>
        </Card>
      )}
    </>
  );
}
