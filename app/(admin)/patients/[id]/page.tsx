import { FamilyEditor, type FamilyLink } from "@/components/patients/family";
import { BranchAccess, type BranchAccessRow } from "@/components/patients/branch-access";
import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { Pencil } from "lucide-react";
import { buttonClass } from "@/components/ui/button";
import { Avatar, Badge, Card, CardHeader, EmptyState } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/form";
import { INVOICE_STATUSES, type InvoiceStatus } from "@/config/billing";
import { APPOINTMENT_STATUSES, type AppointmentStatus } from "@/config/statuses";
import { can, requirePermission } from "@/lib/auth/staff";
import { formatINR } from "@/lib/money";
import { PaymentPanel } from "../../billing/payment-panel";
import { WalletAdjust } from "../../billing/wallet-adjust";
import { PackageStatusActions, SessionActions } from "../../packages/session-actions";
import { AlertNote } from "@/components/clinical/alert-note";
import { MedicalHistoryCard } from "@/components/clinical/medical-history";
import type { MedicalHistory } from "@/config/sop";
import { ConsentCapture } from "@/components/clinical/consent-capture";
import { CONSENT_VISIT_STATUSES, consentApplies, consentVisitCutoff } from "@/lib/consent-rules";
import { SignatureView } from "@/components/clinical/signature-pad";
import { CONSENT_KINDS, CONSENT_LANGS, CONSENT_METHODS, SIGNER_RELATIONS, type ConsentKind } from "@/config/consents";
import { PhotoGallery } from "@/components/clinical/photo-gallery";
import { PhotoUpload } from "@/components/clinical/photo-upload";
import { packageProgress, type SessionStatus } from "@/lib/packages";
import { createClient } from "@/lib/supabase/server";
import { ageFrom, cn, formatDate, formatDateTime, formatPhone } from "@/lib/utils";
import { setPatientActive } from "../actions";
import { TreatmentChart } from "@/components/clinical/treatment-chart";
import { PrintButton } from "@/components/ui/print-button";
import { loadStaffJourney } from "@/lib/treatment-journey-staff";
import { zonedToday } from "@/lib/time";

export const metadata: Metadata = { title: "Patient" };

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "appointments", label: "Appointments" },
  { key: "clinical", label: "Clinical & Rx" },
  { key: "chart", label: "Treatment chart" },
  { key: "packages", label: "Packages" },
  { key: "billing", label: "Billing" },
  { key: "photos", label: "Photos" },
  { key: "consents", label: "Consents" },
  { key: "history", label: "Change history", superAdmin: true },
] as const;

const FIELD_LABELS: Record<string, string> = {
  full_name: "Name",
  phone: "Mobile",
  email: "Email",
  gender: "Gender",
  date_of_birth: "Date of birth",
  profession: "Profession",
  source: "Source",
  referred_by: "Referred by",
  assigned_doctor_id: "Assigned doctor",
  address: "Address",
  tags: "Tags",
  notes: "Notes",
  is_active: "Active",
};

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm text-text">{value || "—"}</dd>
    </div>
  );
}

export default async function PatientPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; created?: string; saved?: string }>;
}) {
  const ctx = await requirePermission("patients", "view");
  const { id } = await params;
  const { tab = "overview", created, saved } = await searchParams;

  const supabase = await createClient();
  const { data: p } = await supabase
    .from("patients")
    .select(
      "*, branch:branches!patients_registered_branch_id_fkey(code, name), doctor:staff_profiles!patients_assigned_doctor_id_fkey(full_name), creator:staff_profiles!patients_created_by_fkey(full_name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (!p) notFound();

  const branch = p.branch as { code: string; name: string } | null;
  const doctor = p.doctor as { full_name: string } | null;
  const creator = p.creator as { full_name: string } | null;
  const address = (p.address ?? {}) as { line1?: string | null; city?: string | null; postal_code?: string | null };
  const age = ageFrom(p.date_of_birth);
  const tabs = TABS.filter((t) => !("superAdmin" in t) || ctx.isSuperAdmin);
  const current = tabs.find((t) => t.key === tab) ?? tabs[0]!;

  // Treatment chart: every course visit by visit (loaded only on its tab).
  const chartToday = zonedToday("Asia/Kolkata");
  const journey = current.key === "chart" ? await loadStaffJourney(supabase, p.id, chartToday) : null;

  const history =
    current.key === "history"
      ? (
          await supabase
            .from("audit_logs")
            .select("id, at, action, before, after, actor_staff_id")
            .eq("table_name", "patients")
            .eq("row_id", p.id)
            .order("at", { ascending: false })
            .limit(50)
        ).data
      : null;
  let familyLinks: FamilyLink[] = [];
  if (current.key === "overview") {
    const { data: fam } = await supabase
      .from("patient_family")
      .select("patient_id, relative_patient_id, relation, is_guardian, ward:patients!patient_family_relative_patient_id_fkey(id, full_name, code), guardian:patients!patient_family_patient_id_fkey(id, full_name, code)")
      .or(`patient_id.eq.${p.id},relative_patient_id.eq.${p.id}`);
    familyLinks = (fam ?? []).map((f) => {
      const manages = f.patient_id === p.id;
      const other = (manages ? f.ward : f.guardian) as { id: string; full_name: string; code: string } | null;
      return { id: other?.id ?? "", name: other?.full_name ?? "—", code: other?.code ?? "", relation: f.relation, guardian: f.is_guardian, direction: manages ? ("manages" as const) : ("managed_by" as const) };
    });
  }
  // Which branches' staff can see this patient (super admins manage sharing; other staff only ever see their own branches).
  let branchAccess: BranchAccessRow[] = [];
  if (current.key === "overview" && ctx.isSuperAdmin) {
    const { data: links } = await supabase.from("patient_branches").select("branch_id, source").eq("patient_id", p.id);
    const rank = ["registered", "appointment", "invoice", "order", "shared"];
    const best = new Map<string, string>();
    for (const l of links ?? []) {
      const had = best.get(l.branch_id);
      if (!had || rank.indexOf(l.source) < rank.indexOf(had)) best.set(l.branch_id, l.source);
    }
    branchAccess = ctx.branches.map((b) => ({ id: b.id, name: b.name, source: best.get(b.id) ?? null }));
  }
  const appointments =
    current.key === "appointments"
      ? (
          await supabase
            .from("appointments")
            .select("id, ref, source, status, type, starts_at, branches(code, timezone), staff:staff_profiles!appointments_staff_id_fkey(full_name), appointment_services(services(name))")
            .eq("patient_id", p.id)
            .neq("status", "draft")
            .order("starts_at", { ascending: false })
            .limit(100)
        ).data
      : null;

  const billing =
    current.key === "billing" && can(ctx, "billing", "view")
      ? await Promise.all([
          supabase
            .from("invoices")
            .select("id, number, invoice_date, status, total_paise, balance_paise, branches(code)")
            .eq("patient_id", p.id)
            .order("invoice_date", { ascending: false })
            .order("number", { ascending: false })
            .limit(100),
          supabase.from("wallets").select("balance_paise").eq("patient_id", p.id).maybeSingle(),
          supabase.from("wallet_transactions").select("id, kind, amount_paise, balance_after, remarks, created_at").eq("patient_id", p.id).order("created_at", { ascending: false }).limit(20),
        ]).then(([inv, w, tx]) => ({ invoices: inv.data ?? [], wallet: w.data?.balance_paise ?? 0, txns: tx.data ?? [] }))
      : null;

  const packages =
    current.key === "packages"
      ? (
          await supabase
            .from("package_instances")
            .select(
              "id, name, status, start_date, valid_till, total_sessions, branch_id, created_at, branches(code), package_instance_sessions(id, seq, name, planned_date, status, completed_at, appointment_id, body_part_ids, signoff, notes, appointments(ref, starts_at), package_instance_session_services(service_id))",
            )
            .eq("patient_id", p.id)
            .order("created_at", { ascending: false })
        ).data
      : null;
  const clinical =
    current.key === "clinical" && can(ctx, "clinical", "view")
      ? await Promise.all([
          supabase
            .from("consultations")
            .select("id, created_at, chief_complaint, diagnosis, follow_up_date, appointment_id, doctor:staff_profiles!consultations_doctor_id_fkey(full_name), appointments(ref)")
            .eq("patient_id", p.id)
            .order("created_at", { ascending: false })
            .limit(50),
          supabase.from("prescriptions").select("id, created_at, items, patient_visible").eq("patient_id", p.id).order("created_at", { ascending: false }).limit(50),
          supabase
            .from("treatment_plans")
            .select("id, title, status, total_paise, created_at, treatment_plan_items(description), doctor:staff_profiles!treatment_plans_doctor_id_fkey(full_name)")
            .eq("patient_id", p.id)
            .order("created_at", { ascending: false })
            .limit(30),
          supabase
            .from("care_tasks")
            .select("id, title, kind, status, created_at, completed_at, report, assignee:staff_profiles!care_tasks_assigned_staff_id_fkey(full_name)")
            .eq("patient_id", p.id)
            .neq("status", "cancelled")
            .order("created_at", { ascending: false })
            .limit(50),
        ]).then(([c, r, pl, t]) => ({ consultations: c.data ?? [], prescriptions: r.data ?? [], plans: pl.data ?? [], tasks: t.data ?? [] }))
      : null;
  const photoData =
    current.key === "photos" && can(ctx, "photos", "view")
      ? await supabase
          .from("photos")
          .select("id, file_path, kind, angle, caption, taken_at")
          .eq("patient_id", p.id)
          .eq("is_active", true)
          .order("taken_at", { ascending: false })
          .limit(120)
          .then(async ({ data }) => {
            const rows = data ?? [];
            const { data: signed } = rows.length ? await supabase.storage.from("clinical-photos").createSignedUrls(rows.map((r) => r.file_path), 3600) : { data: [] };
            const url = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
            return rows.map((r) => ({ id: r.id, url: url.get(r.file_path) ?? null, kind: r.kind, angle: r.angle, caption: r.caption, takenAt: r.taken_at }));
          })
      : null;
  // Consents: current published forms + this patient's signed records (also drives the photo gate hint).
  const consentData =
    current.key === "consents" || current.key === "photos"
      ? await Promise.all([
          supabase.from("consent_documents").select("id, kind, title, body, version, lang, service_id, services(name)").eq("status", "published").order("kind"),
          supabase
            .from("consent_acceptances")
            .select("id, method, evidence, signer_name, signer_relation, accepted_at, consent_document_id, consent_documents(title, version, status, kind), captured:staff_profiles!consent_acceptances_captured_by_fkey(full_name), branches(code)")
            .eq("patient_id", p.id)
            .order("accepted_at", { ascending: false })
            .limit(100),
          // Open visits decide which forms are needed (same rule as the patient portal).
          current.key === "consents"
            ? supabase
                .from("appointments")
                .select("id, starts_at, type, appointment_services(service_id, services(name))")
                .eq("patient_id", p.id)
                .in("status", [...CONSENT_VISIT_STATUSES])
                .gte("ends_at", consentVisitCutoff())
                .order("starts_at")
                .limit(20)
            : Promise.resolve({ data: [] }),
        ]).then(([d, a, v]) => ({ docs: d.data ?? [], acceptances: a.data ?? [], visits: v.data ?? [] }))
      : null;
  const signedDocIds = new Set((consentData?.acceptances ?? []).map((a) => a.consent_document_id));
  type ConsentDoc = NonNullable<typeof consentData>["docs"][number];
  type OpenVisit = { id: string; startsAt: string; type: string; serviceIds: string[]; services: string[] };
  const openVisits: OpenVisit[] = (consentData?.visits ?? []).map((v) => {
    const svc = (v.appointment_services ?? []) as { service_id: string; services: { name: string } | null }[];
    return { id: v.id, startsAt: v.starts_at, type: v.type, serviceIds: svc.map((s) => s.service_id), services: svc.map((s) => s.services?.name).filter(Boolean) as string[] };
  });
  const neededDocs: { doc: ConsentDoc; visit: OpenVisit }[] = [];
  const otherDocs: ConsentDoc[] = [];
  const photoDocList: ConsentDoc[] = [];
  for (const d of consentData?.docs ?? []) {
    if (d.kind === "photo") {
      photoDocList.push(d);
      continue;
    }
    const visit = openVisits.find((v) => consentApplies({ kind: d.kind, service_id: d.service_id }, v));
    if (visit) neededDocs.push({ doc: d, visit });
    else otherDocs.push(d);
  }
  // General and treatment-wide forms first, then each treatment's own form A–Z.
  const formOrder = (d: ConsentDoc) => (d.kind === "general" ? 0 : d.kind === "treatment" ? 1 : 2);
  const byForm = (a: ConsentDoc, b: ConsentDoc) => formOrder(a) - formOrder(b) || a.title.localeCompare(b.title);
  neededDocs.sort((a, b) => byForm(a.doc, b.doc));
  otherDocs.sort(byForm);
  const visitNote = (v: OpenVisit) => `For the visit on ${formatDateTime(v.startsAt)}${v.services.length ? ` · ${v.services.join(", ")}` : ""}`;
  /** One form row. "required": needed for a booked visit; "optional": photo consent; "other": not needed now, no red badge. */
  const consentRow = (d: ConsentDoc, note: string | null, tone: "required" | "optional" | "other", visitId: string | null = null) => {
    const signedCurrent = signedDocIds.has(d.id);
    const signedOlder =
      !signedCurrent &&
      (consentData?.acceptances ?? []).some((a) => (a.consent_documents as { kind: string; title: string } | null)?.kind === d.kind && (a.consent_documents as { title: string } | null)?.title === d.title);
    const canCapture = d.kind === "general" ? can(ctx, "patients", "edit") || can(ctx, "clinical", "consent") : can(ctx, "clinical", "consent");
    return (
      <li key={d.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-text">
            {d.title} <span className="font-normal text-text-muted">· v{d.version}</span>
          </p>
          <p className="text-xs text-text-muted">
            {CONSENT_KINDS[d.kind as ConsentKind]?.label ?? d.kind}
            {(d.services as { name: string } | null)?.name ? ` · ${(d.services as { name: string }).name}` : ""} · {CONSENT_LANGS[d.lang as keyof typeof CONSENT_LANGS] ?? d.lang}
          </p>
          {note && <p className="mt-0.5 text-xs text-text-muted">{note}</p>}
        </div>
        {signedCurrent ? (
          <Badge tone="success">Signed</Badge>
        ) : signedOlder ? (
          <Badge tone="warning">Older version signed</Badge>
        ) : tone === "required" ? (
          <Badge tone="danger">Not signed</Badge>
        ) : tone === "optional" ? (
          <Badge tone="neutral">Optional</Badge>
        ) : null}
        {!signedCurrent && tone === "required" && d.kind !== "general" && !can(ctx, "clinical", "consent") && (
          <span className="text-xs text-text-muted">A doctor, therapist or technician takes this consent</span>
        )}
        {!signedCurrent && canCapture && (
          <ConsentCapture
            doc={{ id: d.id, title: d.title, body: d.body, version: d.version, lang: d.lang }}
            patientId={p.id}
            patientName={p.full_name}
            branchId={ctx.activeBranch?.id ?? p.registered_branch_id}
            hasPhone={!!p.phone}
            appointmentId={visitId}
            label={signedOlder ? "Re-sign" : "Capture"}
          />
        )}
      </li>
    );
  };
  const photoDocs = (consentData?.docs ?? []).filter((d) => d.kind === "photo");
  const photoBlocked = photoDocs.length > 0 && !photoDocs.some((d) => signedDocIds.has(d.id)) ? "Photo consent isn't signed for the current version. Capture it in the Consents tab first." : null;
  const clinicName =
    current.key === "photos" ? ((await supabase.from("businesses").select("name").eq("id", p.business_id).maybeSingle()).data?.name ?? "") : "";

  const [bodyParts, signoffEnabled] =
    current.key === "packages"
      ? await Promise.all([
          supabase.from("body_parts").select("id, name, parent_id, sort").eq("is_active", true).order("sort").then(({ data }) =>
            (data ?? []).map((b) => ({ id: b.id, name: b.name, parentId: b.parent_id })),
          ),
          supabase.from("settings").select("value").is("branch_id", null).eq("key", "packages.signoff_otp").maybeSingle().then(({ data }) => data?.value === true),
        ])
      : [[], false];
  const partName = new Map(bodyParts.map((b) => [b.id, b.name]));

  // Summary tiles (TrueAtoms customer profile): visits, revenue, unpaid, wallet.
  const seeMoney = can(ctx, "billing", "view");
  const [{ count: visitCount }, moneyRows, walletRow] = await Promise.all([
    supabase.from("appointments").select("id", { count: "exact", head: true }).eq("patient_id", p.id).in("status", ["scheduled", "confirmed", "checked_in", "engaged", "completed"]),
    seeMoney ? supabase.from("invoices").select("total_paise, balance_paise, credited_paise, status").eq("patient_id", p.id).neq("status", "void") : Promise.resolve({ data: null }),
    seeMoney ? supabase.from("wallets").select("balance_paise").eq("patient_id", p.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const revenue = (moneyRows.data ?? []).reduce((s, i) => s + i.total_paise - i.credited_paise, 0);
  const unpaid = (moneyRows.data ?? []).reduce((s, i) => s + Math.max(0, i.balance_paise), 0);
  const pendingCount = (moneyRows.data ?? []).filter((i) => i.balance_paise > 0).length;

  const actorIds = [...new Set((history ?? []).map((h) => h.actor_staff_id).filter(Boolean))] as string[];
  const actors = actorIds.length
    ? new Map(((await supabase.from("staff_profiles").select("id, full_name").in("id", actorIds)).data ?? []).map((s) => [s.id, s.full_name]))
    : new Map<string, string>();

  return (
    <>
      {created && (
        <div className="mb-5">
          <FormMessage tone="success">
            Registered. Patient number <strong className="font-mono">{p.code}</strong>. Give this to the patient; they sign in to the portal
            with it or their mobile number.
          </FormMessage>
        </div>
      )}
      {saved && (
        <div className="mb-5">
          <FormMessage tone="success">Changes saved.</FormMessage>
        </div>
      )}

      <Card className="mb-6 p-5 md:p-6">
        <div className="flex flex-wrap items-start gap-5">
          <Avatar name={p.full_name} className="size-16 text-xl" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-[26px] leading-tight text-text">{p.full_name}</h1>
              {!p.is_active && <Badge>Inactive</Badge>}
              {p.tags.map((t) => (
                <Badge key={t} tone={t.toLowerCase() === "vip" ? "gold" : "info"}>
                  {t}
                </Badge>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-muted">
              <span className="rounded-full bg-surface-sunken px-2.5 py-0.5 font-mono text-xs text-text">{p.code}</span>
              <span className="tabular-nums">{formatPhone(p.phone)}</span>
              {(age !== null || p.gender) && <span>{[age !== null ? `${age} years` : null, p.gender].filter(Boolean).join(" · ")}</span>}
              {branch && <span>Registered at {branch.name}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {p.is_active && can(ctx, "appointments", "create") && (
              <>
                <Link href={`/appointments/new?patient=${p.id}`} className={buttonClass("primary", "sm")}>
                  Book appointment
                </Link>
                <Link href={`/appointments/new?patient=${p.id}&mode=procedure`} className={buttonClass("secondary", "sm")}>
                  Book procedure
                </Link>
              </>
            )}
            {p.is_active && can(ctx, "billing", "create") && (
              <Link href={`/billing/new?patient=${p.id}`} className={buttonClass("secondary", "sm")}>
                New bill
              </Link>
            )}
          </div>
          {can(ctx, "patients", "edit") && (
            <div className="flex gap-2">
              <Link href={`/patients/${p.id}/edit`} className={buttonClass("secondary", "sm")}>
                <Pencil className="size-3.5" aria-hidden /> Edit
              </Link>
              {(ctx.isSuperAdmin || can(ctx, "patients", "export")) && (
                <a href={`/patients/${p.id}/export`} className={buttonClass("secondary", "sm")} title="Download everything held about this patient (DPDP), as a JSON file">
                  Export data
                </a>
              )}
              <form action={setPatientActive.bind(null, p.id, !p.is_active)}>
                <button type="submit" className={buttonClass(p.is_active ? "danger" : "secondary", "sm")}>
                  {p.is_active ? "Deactivate" : "Reactivate"}
                </button>
              </form>
            </div>
          )}
        </div>
      </Card>

      {/* Clinical details (allergies, conditions, medicines) only for people who look after the patient:
          clinical staff and the front desk who record them. Not for accounts-only roles (PRD: no clinical data). */}
      {(can(ctx, "clinical", "view") || can(ctx, "patients", "edit")) && (
        <>
          <AlertNote patientId={p.id} note={p.alert_note} canEdit={can(ctx, "patients", "edit")} />
          <div className="mb-6">
            <MedicalHistoryCard
              patientId={p.id}
              history={(p.medical_history ?? null) as MedicalHistory | null}
              declaredAt={p.medical_history_declared_at}
              reviewedAt={p.medical_history_reviewed_at}
              canEdit={can(ctx, "patients", "edit")}
            />
          </div>
        </>
      )}

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4">
          <p className="text-xs text-text-muted">Total appointments</p>
          <p className="mt-1 font-figure text-2xl tabular-nums text-peacock">{visitCount ?? 0}</p>
        </Card>
        {seeMoney && (
          <>
            <Card className="p-4">
              <p className="text-xs text-text-muted">Total revenue</p>
              <p className="mt-1 font-figure text-2xl tabular-nums text-status-completed">{formatINR(revenue, { compact: true })}</p>
            </Card>
            <Card className={cn("p-4", unpaid > 0 && "border-status-no-show/40 bg-status-no-show-tint/40")}>
              <p className="text-xs text-text-muted">Unpaid amount</p>
              <p className={cn("mt-1 font-figure text-2xl tabular-nums", unpaid > 0 ? "text-status-no-show" : "text-text-muted")}>{formatINR(unpaid, { compact: true })}</p>
              {pendingCount > 0 && <p className="text-xs text-status-no-show">{pendingCount} unpaid {pendingCount === 1 ? "bill" : "bills"}</p>}
            </Card>
            <Card className="p-4">
              <p className="text-xs text-text-muted">Wallet balance</p>
              <p className="mt-1 font-figure text-2xl tabular-nums text-text">{formatINR(walletRow.data?.balance_paise ?? 0, { compact: true })}</p>
            </Card>
          </>
        )}
      </div>

      <nav className="mb-5 flex flex-wrap gap-x-1 border-b border-border" aria-label="Patient record">
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={`/patients/${p.id}?tab=${t.key}`}
            aria-current={t.key === current.key ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-4 py-2.5 text-sm",
              t.key === current.key ? "border-accent font-semibold text-text" : "border-transparent text-text-muted hover:text-text",
            )}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {current.key === "overview" && (
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <Card>
            <CardHeader title="Details" />
            <dl className="grid gap-5 p-5 sm:grid-cols-2">
              <Detail label="Email" value={p.email} />
              <Detail label="Date of birth" value={p.date_of_birth ? formatDate(p.date_of_birth) : null} />
              <Detail label="Profession" value={p.profession} />
              <Detail label="Assigned doctor" value={doctor?.full_name} />
              <Detail label="Source" value={p.source} />
              <Detail label="Referred by" value={p.referred_by} />
              <Detail label="Address" value={[address.line1, address.city, address.postal_code].filter(Boolean).join(", ")} />
              <Detail label="Notes" value={p.notes} />
            </dl>
          </Card>
          <Card>
            <CardHeader title="Record" />
            <dl className="grid gap-5 p-5">
              <Detail label="Patient number" value={<span className="font-mono">{p.code}</span>} />
              <Detail label="Registered" value={`${formatDateTime(p.created_at)}${creator ? ` by ${creator.full_name}` : ""}`} />
              <Detail label="Portal access" value={p.portal_user_id ? "Signed in at least once" : "Not used yet"} />
            </dl>
            {ctx.isSuperAdmin && (
              <>
                <p className="px-5 pb-2 text-xs font-medium uppercase tracking-wide text-text-muted">Branches that can see this patient</p>
                <BranchAccess patientId={p.id} rows={branchAccess} canShare />
              </>
            )}
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader title="Family" eyebrow="Guardians can book for and see the record of the family members they manage in the patient portal" />
            <FamilyEditor patientId={p.id} links={familyLinks} canEdit={can(ctx, "patients", "edit")} />
          </Card>
        </div>
      )}

      {current.key === "appointments" && (
        <Card>
          <CardHeader
            title={`${appointments?.length ?? 0} appointment${appointments?.length === 1 ? "" : "s"}`}
            actions={
              can(ctx, "appointments", "create") && (
                <Link href={`/appointments/new?patient=${p.id}`} className={buttonClass("primary", "sm")}>
                  Book appointment
                </Link>
              )
            }
          />
          {appointments && appointments.length > 0 ? (
            <ul className="divide-y divide-border">
              {appointments.map((ap) => {
                const br = ap.branches as { code: string; timezone: string } | null;
                const st = APPOINTMENT_STATUSES[ap.status as AppointmentStatus];
                const when = new Date(ap.starts_at).toLocaleString("en-IN", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                  timeZone: br?.timezone ?? "Asia/Kolkata",
                });
                const svc = ((ap.appointment_services ?? []) as { services: { name: string } | null }[]).map((x) => x.services?.name).filter(Boolean).join(", ");
                return (
                  <li key={ap.id}>
                    <Link href={`/appointments/${ap.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm hover:bg-shell">
                      <span className="w-28 font-mono text-xs text-peacock-deep">{ap.ref}</span>
                      <span className="w-52 font-semibold tabular-nums text-text">{when}</span>
                      {ap.source === "website" && <Badge tone="info">Website</Badge>}
                      <span className="flex-1 text-text-muted">
                        {svc || ap.type} · {(ap.staff as { full_name: string } | null)?.full_name ?? "Any doctor"} · {br?.code}
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold" style={{ background: st.tint === "transparent" ? "var(--color-surface-sunken)" : st.tint, color: st.color }}>
                        <span className="size-1.5 rounded-full" style={{ background: st.color }} />
                        {st.label}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState title="No appointments yet" />
          )}
        </Card>
      )}

      {current.key === "photos" && (
        <Card>
          <CardHeader
            title={photoData ? `${photoData.length} photo${photoData.length === 1 ? "" : "s"}` : "Photos"}
            eyebrow="Private clinical photos. Hidden from the patient unless marked visible."
            actions={
              can(ctx, "photos", "create") && (
                <PhotoUpload businessId={p.business_id} patientId={p.id} branchId={ctx.activeBranch?.id ?? p.registered_branch_id} blockedReason={photoBlocked} blockedHref={photoBlocked ? `/patients/${p.id}?tab=consents` : null} />
              )
            }
          />
          <div className="p-5">
            {!photoData ? (
              <p className="text-sm text-text-muted">Your role can't see clinical photos.</p>
            ) : photoData.length ? (
              <PhotoGallery photos={photoData} canExport={can(ctx, "photos", "export")} clinicName={clinicName} />
            ) : (
              <p className="text-sm text-text-muted">No photos yet. Add before photos at the first visit to compare progress later.</p>
            )}
          </div>
        </Card>
      )}

      {current.key === "consents" && consentData && (
        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title="Consent forms" eyebrow="Only the forms this patient's booked visits need. A treatment's form is asked for once the procedure is booked, not at registration or a consultation." />
            {consentData.docs.length ? (
              <>
                {neededDocs.length ? (
                  <ul className="divide-y divide-border">{neededDocs.map(({ doc, visit }) => consentRow(doc, visitNote(visit), "required", visit.id))}</ul>
                ) : (
                  <p className="px-5 py-4 text-sm text-text-muted">
                    No forms needed right now. When the patient is booked for a procedure, the forms for it show here and go to their portal.
                  </p>
                )}
                {photoDocList.length > 0 && (
                  <ul className="divide-y divide-border border-t border-border">{photoDocList.map((d) => consentRow(d, "Needed only before taking clinical photos", "optional"))}</ul>
                )}
                {otherDocs.length > 0 && (
                  <details className="group border-t border-border">
                    <summary className="cursor-pointer list-none px-5 py-3 text-sm font-semibold text-peacock hover:underline">
                      Other forms ({otherDocs.length}) <span className="font-normal text-text-muted">· only if the patient is having one of these treatments and it isn&apos;t booked yet</span>
                    </summary>
                    <ul className="divide-y divide-border border-t border-border">{otherDocs.map((d) => consentRow(d, null, "other"))}</ul>
                  </details>
                )}
              </>
            ) : (
              <EmptyState title="No consent forms published">
                {can(ctx, "settings", "edit") ? (
                  <>
                    Publish forms in{" "}
                    <Link href="/settings/consents" className="font-semibold text-peacock hover:underline">
                      Settings → Consent forms
                    </Link>
                    .
                  </>
                ) : (
                  "An admin publishes consent forms in Settings."
                )}
              </EmptyState>
            )}
          </Card>
          <Card>
            <CardHeader title="Signed records" />
            {consentData.acceptances.length ? (
              <ul className="divide-y divide-border">
                {consentData.acceptances.map((a) => {
                  const doc = a.consent_documents as { title: string; version: number; status: string } | null;
                  const ev = (a.evidence ?? {}) as { strokes?: number[][]; phone_masked?: string; via?: string };
                  return (
                    <li key={a.id} className="flex flex-wrap items-center gap-4 px-5 py-3.5">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-text">
                          {doc?.title ?? "Consent"} <span className="font-normal text-text-muted">· v{doc?.version}</span>
                          {doc?.status === "archived" && <span className="ml-2 text-xs font-normal text-text-muted">(since replaced)</span>}
                        </p>
                        <p className="text-xs text-text-muted">
                          {formatDateTime(a.accepted_at)} · {CONSENT_METHODS[a.method as keyof typeof CONSENT_METHODS] ?? a.method}
                          {ev.phone_masked ? ` (${ev.phone_masked})` : ""} · signed by {a.signer_name}
                          {a.signer_relation && a.signer_relation !== "self" ? ` (${SIGNER_RELATIONS[a.signer_relation as keyof typeof SIGNER_RELATIONS] ?? a.signer_relation})` : ""} ·{" "}
                          {ev.via === "patient_portal" ? "signed on the patient portal" : <>recorded by {(a.captured as { full_name: string } | null)?.full_name ?? "staff"}</>}
                          {(a.branches as { code: string } | null)?.code ? ` at ${(a.branches as { code: string }).code}` : ""}
                        </p>
                      </div>
                      {ev.strokes?.length ? <SignatureView strokes={ev.strokes} className="h-12 w-28 rounded border border-border bg-white" /> : null}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState title="Nothing signed yet" />
            )}
          </Card>
        </div>
      )}

      {current.key === "clinical" && !clinical && (
        <Card>
          <EmptyState title="Clinical records are restricted">Your role can't see consultations or prescriptions.</EmptyState>
        </Card>
      )}
      {clinical && (
        <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
          <Card>
            <CardHeader title={`${clinical.consultations.length} consultation${clinical.consultations.length === 1 ? "" : "s"}`} eyebrow="Start one from an appointment" />
            {clinical.consultations.length ? (
              <ul className="divide-y divide-border">
                {clinical.consultations.map((c) => (
                  <li key={c.id}>
                    <Link href={c.appointment_id ? `/appointments/${c.appointment_id}/consult` : "#"} className="block px-5 py-3 text-sm hover:bg-shell">
                      <span className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-text">{formatDate(c.created_at)}</span>
                        <span className="font-mono text-xs text-text-muted">{(c.appointments as { ref: string } | null)?.ref}</span>
                      </span>
                      <span className="block text-text">{c.diagnosis.length ? c.diagnosis.join(", ") : c.chief_complaint || "No diagnosis recorded"}</span>
                      <span className="block text-xs text-text-muted">
                        {(c.doctor as { full_name: string } | null)?.full_name ?? ""}
                        {c.follow_up_date ? ` · follow-up ${formatDate(c.follow_up_date)}` : ""}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No consultations yet" />
            )}
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader
              title="Treatment plans"
              eyebrow="Face markup, procedures and costs"
              actions={
                can(ctx, "clinical", "create") && (
                  <Link href={`/patients/${p.id}/plans/new`} className={buttonClass("primary", "sm")}>
                    New treatment plan
                  </Link>
                )
              }
            />
            {clinical.plans.length ? (
              <ul className="divide-y divide-border">
                {clinical.plans.map((pl) => (
                  <li key={pl.id}>
                    <Link href={`/patients/${p.id}/plans/${pl.id}`} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm hover:bg-shell">
                      <span className="min-w-0">
                        <span className="font-semibold text-text">{pl.title}</span>
                        <span className="block truncate text-xs text-text-muted">
                          {formatDate(pl.created_at)} · {(pl.doctor as { full_name: string } | null)?.full_name ?? ""} ·{" "}
                          {(pl.treatment_plan_items as { description: string }[]).map((i) => i.description).join(", ") || "No procedures yet"}
                        </span>
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="tabular-nums">{formatINR(pl.total_paise)}</span>
                        <Badge tone={pl.status === "accepted" || pl.status === "completed" ? "success" : pl.status === "declined" ? "neutral" : "info"}>{pl.status}</Badge>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No treatment plans yet">Plan procedures on the patient's photo or a face diagram, then turn the plan into an invoice.</EmptyState>
            )}
          </Card>
          {clinical.tasks.length > 0 && (
            <Card className="lg:col-span-2">
              <CardHeader title="Procedures & tasks" eyebrow="Reports filed by the team" />
              <ul className="divide-y divide-border">
                {clinical.tasks.map((tk) => {
                  const rep = tk.report as { outcome?: string; notes?: string; complications?: string } | null;
                  return (
                    <li key={tk.id}>
                      <Link href={`/tasks/${tk.id}`} className="block px-5 py-3 text-sm hover:bg-shell">
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-text">{tk.title}</span>
                          <Badge tone={tk.status === "done" ? "success" : tk.status === "in_progress" ? "info" : "warning"}>{tk.status.replace("_", " ")}</Badge>
                        </span>
                        <span className="block text-xs text-text-muted">
                          {formatDate(tk.completed_at ?? tk.created_at)} · {(tk.assignee as { full_name: string } | null)?.full_name ?? "unassigned"}
                          {rep?.outcome ? ` · ${rep.outcome}` : ""}
                        </span>
                        {rep?.complications && <span className="block text-xs text-destructive">{rep.complications}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
          <Card>
            <CardHeader title="Prescriptions" />
            {clinical.prescriptions.length ? (
              <ul className="divide-y divide-border">
                {clinical.prescriptions.map((r) => (
                  <li key={r.id}>
                    <Link href={`/prescriptions/${r.id}`} className="block px-5 py-3 text-sm hover:bg-shell">
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-text">{formatDate(r.created_at)}</span>
                        {!r.patient_visible && <Badge>Hidden from patient</Badge>}
                      </span>
                      <span className="block truncate text-xs text-text-muted">{(r.items as { drug: string }[]).map((i) => i.drug).join(", ")}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No prescriptions yet" />
            )}
          </Card>
        </div>
      )}

      {packages && (
        <div className="flex flex-col gap-5">
          {packages.length === 0 && (
            <Card>
              <EmptyState title="No packages yet">Sell a package from a new invoice; its sessions are planned automatically.</EmptyState>
            </Card>
          )}
          {packages.map((pk) => {
            const sessions = [...((pk.package_instance_sessions ?? []) as {
              id: string;
              seq: number;
              name: string;
              planned_date: string | null;
              status: SessionStatus;
              completed_at: string | null;
              appointment_id: string | null;
              appointments: { ref: string; starts_at: string } | null;
              package_instance_session_services: { service_id: string }[];
              body_part_ids: string[];
              signoff: { phone_masked?: string; verified_at?: string } | null;
              notes: string | null;
            }[])].sort((a, b) => a.seq - b.seq);
            const prog = packageProgress(sessions);
            return (
              <Card key={pk.id}>
                <CardHeader
                  eyebrow={`${(pk.branches as { code: string } | null)?.code ?? ""} · started ${formatDate(pk.start_date)}${pk.valid_till ? ` · valid till ${formatDate(pk.valid_till)}` : ""}`}
                  title={
                    <span className="flex flex-wrap items-center gap-2">
                      {pk.name}
                      <Badge tone={pk.status === "active" ? "info" : pk.status === "completed" ? "success" : pk.status === "paused" ? "warning" : "neutral"}>{pk.status}</Badge>
                    </span>
                  }
                  actions={<PackageStatusActions instanceId={pk.id} status={pk.status} canEdit={can(ctx, "appointments", "edit")} canDiscontinue={can(ctx, "billing", "approve")} />}
                />
                <div className="px-5 pt-4">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-text">
                      {prog.done} of {prog.total} sessions done
                    </span>
                    <span className="text-text-muted">{prog.remaining} remaining</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-sunken" role="progressbar" aria-valuenow={prog.percent} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-status-completed" style={{ width: `${prog.percent}%` }} />
                  </div>
                </div>
                <ul className="mt-3 divide-y divide-border">
                  {sessions.map((s) => {
                    const svc = s.package_instance_session_services.map((x) => x.service_id);
                    const bookHref = `/appointments/new?branch=${pk.branch_id}&patient=${p.id}&session=${s.id}${svc.length ? `&services=${svc.join(",")}` : ""}`;
                    return (
                      <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-2.5 text-sm">
                        <span className="w-8 tabular-nums text-text-muted">#{s.seq}</span>
                        <span className="min-w-36 flex-1 text-text">
                          {s.name}
                          {s.status === "completed" && (s.body_part_ids.length > 0 || s.notes || s.signoff?.verified_at) && (
                            <span className="block text-xs text-text-muted">
                              {s.body_part_ids.map((id) => partName.get(id)).filter(Boolean).join(", ")}
                              {s.notes ? `${s.body_part_ids.length ? " · " : ""}${s.notes}` : ""}
                              {s.signoff?.verified_at ? " · signed off by patient (OTP)" : ""}
                            </span>
                          )}
                        </span>
                        <span className="w-32 tabular-nums text-text-muted">
                          {s.status === "completed" && s.completed_at ? formatDate(s.completed_at) : s.planned_date ? formatDate(s.planned_date) : "Not planned"}
                        </span>
                        <span className="w-40">
                          <Badge tone={s.status === "completed" ? "success" : s.status === "scheduled" ? "info" : s.status === "missed" ? "danger" : "neutral"}>
                            {s.status === "scheduled" && s.appointments ? `Booked · ${s.appointments.ref}` : s.status}
                          </Badge>
                        </span>
                        <span className="ml-auto">
                          {s.status === "scheduled" && s.appointment_id ? (
                            <Link href={`/appointments/${s.appointment_id}`} className={buttonClass("secondary", "xs")}>
                              Open appointment
                            </Link>
                          ) : (
                            (pk.status === "active" || s.status === "completed") && (
                              <SessionActions
                                instanceId={pk.id}
                                sessionId={s.id}
                                seq={s.seq}
                                plannedDate={s.planned_date}
                                status={s.status}
                                bookHref={bookHref}
                                canEdit={can(ctx, "appointments", "edit")}
                                canBook={can(ctx, "appointments", "create")}
                                bodyParts={bodyParts}
                                initialParts={s.body_part_ids}
                                signoffEnabled={signoffEnabled}
                              />
                            )
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            );
          })}
        </div>
      )}

      {current.key === "billing" && !billing && (
        <Card>
          <EmptyState title="Billing is restricted">Your role can&apos;t see invoices.</EmptyState>
        </Card>
      )}

      {billing && (
        <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
          <Card>
            <CardHeader
              title={`${billing.invoices.length} invoice${billing.invoices.length === 1 ? "" : "s"}`}
              eyebrow={(() => {
                const due = billing.invoices.filter((i) => i.status === "unpaid" || i.status === "partial").reduce((s, i) => s + i.balance_paise, 0);
                return due ? `${formatINR(due)} due` : "Nothing due";
              })()}
              actions={
                can(ctx, "billing", "create") && (
                  <Link href={`/billing/new?patient=${p.id}`} className={buttonClass("primary", "sm")}>
                    New invoice
                  </Link>
                )
              }
            />
            {billing.invoices.length ? (
              <ul className="divide-y divide-border">
                {billing.invoices.map((i) => {
                  const st = INVOICE_STATUSES[i.status as InvoiceStatus];
                  return (
                    <li key={i.id}>
                      <Link href={`/billing/${i.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm hover:bg-shell">
                        <span className="w-36 font-mono text-xs text-peacock-deep">{i.number}</span>
                        <span className="w-28 tabular-nums text-text-muted">{formatDate(i.invoice_date)}</span>
                        <span className="flex-1 font-semibold tabular-nums text-text">{formatINR(i.total_paise)}</span>
                        {i.balance_paise > 0 && i.status !== "void" && <span className="tabular-nums text-destructive">{formatINR(i.balance_paise)} due</span>}
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <EmptyState title="No invoices yet" />
            )}
          </Card>
          <div className="flex flex-col gap-6">
            <Card>
              <CardHeader eyebrow="Wallet" title={formatINR(billing.wallet)} actions={can(ctx, "billing", "approve") && <WalletAdjust patientId={p.id} />} />
              {can(ctx, "billing", "create") && (
                <div className="border-b border-border p-5">
                  <p className="mb-3 text-sm text-text-muted">Take an advance; it can pay any future invoice at any branch.</p>
                  <PaymentPanel branchId={ctx.activeBranch?.id ?? ctx.staff.homeBranchId} patientId={p.id} invoiceId={null} balancePaise={null} walletPaise={billing.wallet} />
                </div>
              )}
              {billing.txns.length ? (
                <ul className="divide-y divide-border text-sm">
                  {billing.txns.map((t) => (
                    <li key={t.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                      <span>
                        <span className="capitalize text-text">{t.kind}</span>
                        <span className="block text-xs text-text-muted">
                          {formatDateTime(t.created_at)}
                          {t.remarks ? ` · ${t.remarks}` : ""}
                        </span>
                      </span>
                      <span className={cn("tabular-nums", t.amount_paise > 0 ? "text-status-completed" : "text-text")}>
                        {t.amount_paise > 0 ? "+" : "−"}
                        {formatINR(Math.abs(t.amount_paise))}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-4 text-sm text-text-muted">No wallet activity.</p>
              )}
            </Card>
          </div>
        </div>
      )}


      {current.key === "chart" && journey && (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-text">Treatment chart</h2>
              <p className="text-sm text-text-muted">Every course visit by visit: what was done, products, who did it, and what&apos;s next. The patient sees the same chart (without internal notes) in their portal.</p>
            </div>
            <PrintButton label="Print chart" />
          </div>
          <TreatmentChart courses={journey.courses} consultations={journey.consultations} upcoming={journey.upcoming} audience="staff" today={chartToday} />
        </section>
      )}

      {current.key === "history" && (
        <Card>
          {history && history.length > 0 ? (
            <ul className="divide-y divide-border">
              {history.map((h) => {
                const after = (h.after ?? {}) as Record<string, unknown>;
                const before = (h.before ?? {}) as Record<string, unknown>;
                const fields = h.action === "UPDATE" ? Object.keys(after).filter((k) => k in FIELD_LABELS) : [];
                return (
                  <li key={h.id} className="px-5 py-3 text-sm">
                    <p className="text-text">
                      <span className="font-semibold">{h.action === "INSERT" ? "Registered" : h.action === "UPDATE" ? "Updated" : "Deleted"}</span>
                      {" by "}
                      {(h.actor_staff_id && actors.get(h.actor_staff_id)) ?? "system"}
                      <span className="text-text-muted"> · {formatDateTime(h.at)}</span>
                    </p>
                    {fields.length > 0 && (
                      <ul className="mt-1 text-xs text-text-muted">
                        {fields.map((f) => (
                          <li key={f}>
                            {FIELD_LABELS[f]}: {JSON.stringify(before[f])} → {JSON.stringify(after[f])}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState title="No changes recorded" />
          )}
        </Card>
      )}
    </>
  );
}
