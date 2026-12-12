import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Sidebar, type NavKey } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { SopGate } from "@/components/hr/sop-gate";
import { DraftScope } from "@/components/drafts";
import { can, requireStaff } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";
import { loadWorkday, type Workday as WorkdayData } from "@/lib/workday";
import { Workday } from "@/components/layout/workday";

// Every page here depends on the signed-in user; never cache or prerender.
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  // The SOP check doesn't depend on the staff context: start it now so both load in the same round trip.
  const pendingSopQuery = supabase.rpc("my_pending_sop").then((r) => r); // .then() sends it now (builders are lazy)
  const ctx = await requireStaff();
  // Second guard (proxy.ts is the first): nothing renders for someone still on a temporary password.
  const { data: claimData } = await supabase.auth.getClaims();
  if ((claimData?.claims?.app_metadata as { must_change_password?: boolean } | undefined)?.must_change_password === true) redirect("/set-password");

  const visible: NavKey[] = ["dashboard", "tasks", "commissions"];
  if (can(ctx, "enquiries", "view") || can(ctx, "patients", "view")) visible.push("followups");
  if (can(ctx, "operations", "view")) visible.push("operations", "quality");
  if (can(ctx, "appointments", "view")) visible.push("appointments");
  if (can(ctx, "patients", "view")) visible.push("patients");
  if (can(ctx, "enquiries", "view")) visible.push("enquiries");
  // Doctors don't use Billing (clinic decision, 12 Dec 2026; the permission itself is removed in migration 076).
  if (can(ctx, "billing", "view") && ctx.staff.roleKey !== "doctor") visible.push("billing");
  if (can(ctx, "pharmacy", "view")) visible.push("pharmacy");
  if (can(ctx, "catalog", "view")) visible.push("catalog");
  if (can(ctx, "staff", "view")) visible.push("staff");
  // Messages (email templates / outbox) returns to the menu once Resend is connected.
  if (can(ctx, "reports", "view")) visible.push("reports");
  if (can(ctx, "settings", "view")) visible.push("settings");
  // Everyone sees their own activity; Center Heads their center's staff; super admins every center.
  visible.push("activity");
  if (can(ctx, "hr", "view")) visible.push("hr");
  if (can(ctx, "payroll", "view")) visible.push("payroll");

  // SOP 17–18: nobody works in MAYUR before acknowledging the current SOP for their role.
  const { data: pendingSop } = await pendingSopQuery;
  let gate: React.ReactNode = null;
  if (pendingSop) {
    const [{ data: doc }, { data: me }] = await Promise.all([
      supabase.from("sop_documents").select("id, title, version, effective_date, approved_by, file_path").eq("id", pendingSop).maybeSingle(),
      supabase.from("staff_profiles").select("reports_to").eq("id", ctx.staff.id).maybeSingle(),
    ]);
    const manager = me?.reports_to ? (await supabase.from("staff_profiles").select("full_name").eq("id", me.reports_to).maybeSingle()).data?.full_name ?? null : null;
    if (doc) {
      const signed = doc.file_path ? (await supabase.storage.from("sop-documents").createSignedUrl(doc.file_path, 3600)).data?.signedUrl ?? null : null;
      gate = (
        <SopGate
          doc={{ id: doc.id, title: doc.title, version: doc.version, effectiveDate: doc.effective_date, approvedBy: doc.approved_by }}
          downloadUrl={signed}
          employee={{ name: ctx.staff.fullName, designation: ctx.staff.roleLabel, manager }}
          branches={ctx.branches.map((b) => ({ id: b.id, name: b.name }))}
          defaultBranchId={ctx.activeBranch?.id ?? ctx.staff.homeBranchId}
        />
      );
    }
  }

  // Start-of-day cards, new-task pop-up and the attention dots stream in after the page: they never hold it up.
  const empty: WorkdayData = { date: "", cards: [], newTasks: [], attention: [] };
  const workday = gate ? Promise.resolve(empty) : loadWorkday(ctx).catch(() => empty);
  const topbarProps = {
    branches: ctx.branches,
    activeBranchId: ctx.activeBranch?.id ?? null,
    allowAll: ctx.isSuperAdmin,
    user: { name: ctx.staff.fullName, role: ctx.staff.roleLabel },
    visible,
  };

  return (
    <div className="flex min-h-screen bg-canvas print:bg-white">
      <div className="contents print:hidden">
        <Suspense fallback={<Sidebar visible={visible} />}>
          <SidebarWithAttention visible={visible} workday={workday} />
        </Suspense>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="contents print:hidden">
          <Suspense fallback={<Topbar {...topbarProps} />}>
            <TopbarWithAttention props={topbarProps} workday={workday} />
          </Suspense>
        </div>
        <Suspense fallback={null}>
          <WorkdayLayer staffId={ctx.staff.id} workday={workday} />
        </Suspense>
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 md:px-8 md:py-8 print:max-w-none print:p-0"><DraftScope ownerId={ctx.staff.id}>{gate ?? children}</DraftScope>
        </main>
      </div>
    </div>
  );
}

async function SidebarWithAttention({ visible, workday }: { visible: NavKey[]; workday: Promise<WorkdayData> }) {
  const w = await workday;
  return <Sidebar visible={visible} attention={w.attention.filter((k) => visible.includes(k))} />;
}

async function TopbarWithAttention({ props, workday }: { props: React.ComponentProps<typeof Topbar>; workday: Promise<WorkdayData> }) {
  const w = await workday;
  return <Topbar {...props} attention={w.attention.filter((k) => props.visible.includes(k))} />;
}

async function WorkdayLayer({ staffId, workday }: { staffId: string; workday: Promise<WorkdayData> }) {
  const w = await workday;
  return <Workday staffId={staffId} cards={w.cards} newTasks={w.newTasks} />;
}
