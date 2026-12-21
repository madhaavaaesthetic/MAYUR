"use client";

import Image from "next/image";
import Link from "@/components/ui/link";
import { Suspense, use, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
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
  Menu,
  MessageCircle,
  Pill,
  Receipt,
  ScrollText,
  ShieldCheck,
  Settings,
  Sparkles,
  UserCog,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { iconButtonClass } from "@/components/ui/button";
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
  | "activity"
  | "hr"
  | "payroll";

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
  { key: "payroll", label: "Salaries", href: "/payroll", icon: Wallet },
  { key: "messages", label: "Messages", href: "/messages", icon: MessageCircle, soon: "M2" },
  { key: "commissions", label: "Incentives", href: "/commissions", icon: BadgeIndianRupee },
  { key: "reports", label: "Reports", href: "/reports", icon: ChartColumn },
  { key: "settings", label: "Settings", href: "/settings", icon: Settings },
  { key: "activity", label: "Activity log", href: "/activity", icon: ScrollText },
];

/** Menu items the signed-in role can open. Shared by the desktop sidebar and the phone drawer. */
function NavList({ visible, attention = [], onNavigate }: { visible: NavKey[]; attention?: NavKey[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const allowed = new Set(visible);
  const flagged = new Set(attention);
  return (
    <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Main">
      <ul className="flex flex-col gap-0.5">
        {ITEMS.filter((item) => allowed.has(item.key) && !item.soon).map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-sm transition-colors duration-150 md:py-2",
                  active ? "bg-sidebar-hover font-semibold text-white" : "hover:bg-sidebar-hover hover:text-white",
                )}
              >
                {active && <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-sidebar-active" aria-hidden />}
                <Icon className={cn("size-5", active && "text-sidebar-active")} aria-hidden />
                {item.label}
                {flagged.has(item.key) && !active && (
                  <span className="ml-auto size-2.5 animate-pulse rounded-full bg-[#facc15] shadow-[0_0_8px_2px_rgba(250,204,21,0.7)]" title="Needs attention">
                    <span className="sr-only">needs attention</span>
                  </span>
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Logo({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link href="/dashboard" onClick={onNavigate} className="flex items-center rounded-xl bg-white px-3 py-2">
      <Image src="/logo.png" alt="MAYUR" width={1812} height={868} className="h-auto w-full" priority />
    </Link>
  );
}

export function Sidebar({ visible, attention }: { visible: NavKey[]; attention?: NavKey[] }) {
  return (
    <aside className="sticky top-0 hidden h-screen w-[248px] shrink-0 flex-col bg-sidebar text-sidebar-text md:flex">
      <div className="px-5 pb-4 pt-5">
        <Logo />
      </div>
      <NavList visible={visible} attention={attention} />
    </aside>
  );
}

/** Phones and small tablets (below md): a menu button that opens the same navigation as a drawer. */
/** Phone menu dots arrive after the page (a promise from the server), so the top bar never waits or remounts. */
function AttentionDot({ attention }: { attention: Promise<NavKey[]> }) {
  const keys = use(attention);
  return keys.length ? <span className="absolute right-1.5 top-1.5 size-2 animate-pulse rounded-full bg-[#facc15] shadow-[0_0_6px_2px_rgba(250,204,21,0.7)]" aria-hidden /> : null;
}
function DrawerNav({ visible, attention, onNavigate }: { visible: NavKey[]; attention: Promise<NavKey[]>; onNavigate: () => void }) {
  return <NavList visible={visible} attention={use(attention)} onNavigate={onNavigate} />;
}

export function MobileNav({ visible, attention }: { visible: NavKey[]; attention?: Promise<NavKey[]> }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={iconButtonClass("default", "relative size-10 md:hidden")} aria-label="Open menu" aria-expanded={open}>
        <Menu className="!size-5" aria-hidden />
        {attention && (
          <Suspense fallback={null}>
            <AttentionDot attention={attention} />
          </Suspense>
        )}
      </button>
      {/* Rendered on <body>: the top bar's frosted-glass backdrop-filter would otherwise trap this
          fixed drawer inside the 64px bar (only a strip of the menu showed on phones). */}
      {open && createPortal(
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" className="absolute inset-0 bg-night/50 backdrop-blur-[2px]" aria-label="Close menu" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[min(19rem,85vw)] animate-[drawer-in_220ms_var(--ease-expo)] flex-col bg-sidebar text-sidebar-text shadow-[var(--shadow-pop)]">
            <div className="flex items-center gap-3 px-5 pb-4 pt-5">
              <div className="flex-1">
                <Logo onNavigate={() => setOpen(false)} />
              </div>
              <button ref={closeRef} type="button" onClick={() => setOpen(false)} className="inline-flex size-10 items-center justify-center rounded-full text-sidebar-text hover:bg-sidebar-hover" aria-label="Close menu">
                <X className="size-5" aria-hidden />
              </button>
            </div>
            {attention ? (
              <Suspense fallback={<NavList visible={visible} onNavigate={() => setOpen(false)} />}>
                <DrawerNav visible={visible} attention={attention} onNavigate={() => setOpen(false)} />
              </Suspense>
            ) : (
              <NavList visible={visible} onNavigate={() => setOpen(false)} />
            )}
          </aside>
        </div>,
        document.body,
      )}
    </>
  );
}
