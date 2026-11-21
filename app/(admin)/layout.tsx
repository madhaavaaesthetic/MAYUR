import { Sidebar, type NavKey } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { can, requireStaff } from "@/lib/auth/staff";

// Every page here depends on the signed-in user; never cache or prerender.
export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireStaff();

  const visible: NavKey[] = ["dashboard", "tasks"];
  if (can(ctx, "operations", "view")) visible.push("operations", "quality");
  if (can(ctx, "appointments", "view")) visible.push("appointments");
  if (can(ctx, "patients", "view")) visible.push("patients");
  if (can(ctx, "enquiries", "view")) visible.push("enquiries");
  if (can(ctx, "billing", "view")) visible.push("billing");
  if (can(ctx, "pharmacy", "view")) visible.push("pharmacy");
  if (can(ctx, "catalog", "view")) visible.push("catalog");
  if (can(ctx, "staff", "view")) visible.push("staff");
  if (can(ctx, "messages", "view")) visible.push("messages");
  if (can(ctx, "reports", "view")) visible.push("reports");
  if (can(ctx, "settings", "view")) visible.push("settings");
  if (ctx.isSuperAdmin) visible.push("audit");

  return (
    <div className="flex min-h-screen bg-canvas print:bg-white">
      <div className="contents print:hidden">
        <Sidebar visible={visible} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="contents print:hidden">
          <Topbar
            branches={ctx.branches}
            activeBranchId={ctx.activeBranch?.id ?? null}
            allowAll={ctx.isSuperAdmin}
            user={{ name: ctx.staff.fullName, role: ctx.staff.roleLabel }}
          />
        </div>
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 md:px-8 md:py-8 print:max-w-none print:p-0">{children}</main>
      </div>
    </div>
  );
}
