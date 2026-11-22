"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  ChartColumn,
  ClipboardCheck,
  ClipboardList,
  BellRing,
  BadgeIndianRupee,
  IdCard,
  Inbox,
  LayoutDashboard,
  MessageCircle,
  Pill,
  Receipt,
  ScrollText,
  ShieldCheck,
  Settings,
  Sparkles,
  UserCog,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type NavKey =
  | "dashboard"
  | "tasks"
  | "followups"
  | "commissions"
  | "operations"
  | "quality"
  | "appointments"
  | "patients"
  | "enquiries"
  | "billing"
  | "pharmacy"
  | "catalog"
  | "staff"
  | "messages"
  | "reports"
  | "settings"
  | "audit"
  | "hr";

const ITEMS: { key: NavKey; label: string; href: string; icon: typeof Users; soon?: string }[] = [
  { key: "dashboard", label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { key: "tasks", label: "Tasks", href: "/tasks", icon: ClipboardList },
  { key: "followups", label: "Follow-ups", href: "/followups", icon: BellRing },
  { key: "operations", label: "Operations", href: "/operations", icon: ClipboardCheck },
  { key: "quality", label: "Quality", href: "/quality", icon: ShieldCheck },
  { key: "appointments", label: "Appointments", href: "/appointments", icon: CalendarDays },
  { key: "patients", label: "Patients", href: "/patients", icon: Users },
  { key: "enquiries", label: "Enquiries", href: "/enquiries", icon: Inbox },
  { key: "billing", label: "Billing", href: "/billing", icon: Receipt },
  { key: "pharmacy", label: "Pharmacy & Stock", href: "/pharmacy", icon: Pill },
  { key: "catalog", label: "Services & Packages", href: "/catalog", icon: Sparkles },
  { key: "staff", label: "Staff", href: "/staff", icon: UserCog },
  { key: "hr", label: "HR & attendance", href: "/hr", icon: IdCard },
  { key: "messages", label: "Messages", href: "/messages", icon: MessageCircle, soon: "M2" },
  { key: "commissions", label: "Incentives", href: "/commissions", icon: BadgeIndianRupee },
  { key: "reports", label: "Reports", href: "/reports", icon: ChartColumn },
  { key: "settings", label: "Settings", href: "/settings", icon: Settings },
  { key: "audit", label: "Audit log", href: "/audit", icon: ScrollText },
];

export function Sidebar({ visible }: { visible: NavKey[] }) {
  const pathname = usePathname();
  const allowed = new Set(visible);

  return (
    <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col bg-sidebar text-sidebar-text md:flex">
      <div className="px-5 pb-4 pt-5">
        <Link href="/dashboard" className="flex items-center rounded-xl bg-white px-3 py-2">
          <Image src="/logo.png" alt="MAYUR" width={1812} height={868} className="h-auto w-full" priority />
        </Link>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Main">
        <ul className="flex flex-col gap-0.5">
          {ITEMS.filter((item) => allowed.has(item.key)).map((item) => {
            const Icon = item.icon;
            const active = !item.soon && (pathname === item.href || pathname.startsWith(`${item.href}/`));
            if (item.soon) {
              return (
                <li key={item.key}>
                  <span
                    className="flex items-center gap-3 rounded-[10px] px-3 py-2 text-sm text-sidebar-text/45"
                    title={`Arrives in milestone ${item.soon}`}
                  >
                    <Icon className="size-5" aria-hidden />
                    <span className="flex-1">{item.label}</span>
                    <span className="rounded-full border border-sidebar-text/20 px-1.5 text-[10px] font-semibold uppercase tracking-wider">
                      Soon
                    </span>
                  </span>
                </li>
              );
            }
            return (
              <li key={item.key}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex items-center gap-3 rounded-[10px] px-3 py-2 text-sm transition-colors duration-150",
                    active ? "bg-sidebar-hover font-semibold text-white" : "hover:bg-sidebar-hover hover:text-white",
                  )}
                >
                  {active && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-sidebar-active" aria-hidden />}
                  <Icon className={cn("size-5", active && "text-sidebar-active")} aria-hidden />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
