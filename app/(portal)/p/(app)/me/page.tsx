import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { LogOut } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { DataRequestForm, ProfileSwitcher, RequestForm } from "@/components/portal/widgets";
import { requirePatient } from "@/lib/portal";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatPhone } from "@/lib/utils";
import { portalSignOut } from "../../actions";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "My profile" };

/** Profile (read-only: changes go through reception to protect the account), family, requests, sign out. */
export default async function MePage() {
  const me = await requirePatient();
  const { data: p } = await createAdminClient().from("patients").select("full_name, code, phone, email, gender, date_of_birth, branches!patients_registered_branch_id_fkey(name, phone)").eq("id", me.patientId).single();
  const branch = p?.branches as { name: string; phone: string | null } | null;
  const { data: requests } = await me.supabase.from("data_requests").select("id, kind, status, requested_at").eq("patient_id", me.patientId).order("requested_at", { ascending: false }).limit(10);
  return (
    <>
      <Card>
        <CardHeader eyebrow="Profile" title={p?.full_name ?? me.patient.full_name} />
        <dl className="grid grid-cols-[110px_minmax(0,1fr)] gap-x-3 gap-y-2 px-5 py-4 text-sm [&_dd]:[overflow-wrap:anywhere]">
          <dt className="text-text-muted">Patient ID</dt>
          <dd className="font-mono">{p?.code}</dd>
          <dt className="text-text-muted">Mobile</dt>
          <dd>{formatPhone(p?.phone ?? null)}</dd>
          <dt className="text-text-muted">Email</dt>
          <dd>{p?.email ?? "—"}</dd>
          {p?.date_of_birth && (
            <>
              <dt className="text-text-muted">Date of birth</dt>
              <dd>{new Date(`${p.date_of_birth}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</dd>
            </>
          )}
          <dt className="text-text-muted">Clinic</dt>
          <dd>
            {branch?.name}
            {branch?.phone ? ` · ${formatPhone(branch.phone)}` : ""}
          </dd>
        </dl>
        <p className="border-t border-border px-5 py-3 text-xs text-text-muted">To keep your account safe, details are changed by the clinic. Send a request below.</p>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="text-sm">
          <p className="font-semibold">Health details</p>
          <p className="text-text-muted">Medical conditions, allergies and medicines. Keep these up to date.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/p/me/health" className={buttonClass("primary", "sm")}>
            Update
          </Link>
          <Link href="/p/consents" className={buttonClass("secondary", "sm")}>
            Consent forms
          </Link>
        </div>
      </Card>

      <Card>
        <CardHeader eyebrow="Family" title="Family members" />
        <div className="flex flex-col gap-3 px-5 pb-5 text-sm">
          {me.profiles.length > 1 ? (
            <>
              <p className="text-text-muted">You can see and book for these family members. Choose whose record to open:</p>
              <ProfileSwitcher profiles={me.profiles} active={me.patientId} />
            </>
          ) : (
            <p className="text-text-muted">The clinic can link your children or parents to your account so you can book and see their records. Ask below.</p>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader eyebrow="Help" title="Ask the clinic" />
        <div className="px-5 pb-5">
          <RequestForm />
        </div>
      </Card>

      <Card>
        <CardHeader eyebrow="Privacy" title="My data" />
        <div className="flex flex-col gap-4 px-5 pb-5 text-sm">
          <p className="text-text-muted">Under India&apos;s Digital Personal Data Protection Act you can get a copy of your data, ask for corrections, or ask us to delete it.</p>
          <a href="/p/my-data" className={buttonClass("secondary", "sm", "self-start")}>
            Download my data (JSON)
          </a>
          <DataRequestForm />
          {(requests ?? []).length > 0 && (
            <ul className="divide-y divide-border text-xs">
              {(requests ?? []).map((r) => (
                <li key={r.id} className="flex justify-between gap-3 py-2">
                  <span>{r.kind === "erasure" ? "Delete my data" : r.kind === "correction" ? "Correction" : "Copy of data"}</span>
                  <span className="text-text-muted">
                    {r.status.replace("_", " ")} · {new Date(r.requested_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>

      <Card className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm">
        <Link href="/p/notifications" className={buttonClass("secondary", "sm")}>
          Notifications
        </Link>
        <Link href="/p/treatments" className={buttonClass("secondary", "sm")}>
          Treatments & prescriptions
        </Link>
        <Link href="/p/bills" className={buttonClass("secondary", "sm")}>
          Bills
        </Link>
        <form action={portalSignOut}>
          <button className="inline-flex items-center gap-1.5 font-semibold text-text-muted hover:text-text">
            <LogOut className="size-4" aria-hidden /> Sign out
          </button>
        </form>
      </Card>
    </>
  );
}
