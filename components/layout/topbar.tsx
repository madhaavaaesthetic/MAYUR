"use client";

import Link from "@/components/ui/link";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Building2, CircleHelp, LogOut, Search } from "lucide-react";
import { Avatar } from "@/components/ui/card";
import { LiveRefresh } from "./live-refresh";
import { MobileNav, type NavKey } from "./sidebar";
import { iconButtonClass } from "@/components/ui/button";
import { NotificationBell } from "./notification-bell";
import { switchBranch } from "@/app/(admin)/actions";
import { signOut } from "@/app/(auth)/login/actions";
import { forgetDrafts } from "@/components/drafts";

type Branch = { id: string; code: string; name: string };

export function Topbar({
  branches,
  activeBranchId,
  allowAll,
  user,
  visible,
  attention,
}: {
  branches: Branch[];
  activeBranchId: string | null;
  allowAll: boolean;
  user: { name: string; role: string };
  visible: NavKey[];
  /** Menu tabs with something waiting; a promise so the bar renders at once and the dots stream in. */
  attention?: Promise<NavKey[]>;
}) {
  const router = useRouter();
  const [switching, startSwitch] = useTransition();
  // Switch, then fetch the page again: the page must be drawn in a request that already carries the new
  // branch (drawing it in the switch request itself showed the old branch until the next navigation).
  const pickBranch = (value: string) =>
    startSwitch(async () => {
      const fd = new FormData();
      fd.set("branch", value);
      await switchBranch(fd);
      router.refresh();
    });

  return (
    <header className="glass sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border !border-x-0 !border-t-0 px-3 sm:gap-4 md:px-8">
      <MobileNav visible={visible} attention={attention} />
      {/* Patient search only for people who can see patients (HR and similar roles got "no permission"). */}
      {visible.includes("patients") ? (
        <>
      <Link href="/patients" className={iconButtonClass("default", "size-10 sm:hidden")} aria-label="Search patients">
        <Search aria-hidden />
      </Link>
      <form action="/patients" className="relative hidden min-w-0 flex-1 sm:block md:max-w-md" role="search">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
        <label htmlFor="global-search" className="sr-only">
          Search patients
        </label>
        <input
          id="global-search"
          name="q"
          placeholder="Search patient name, phone, patient no. or booking ref"
          className="h-10 w-full rounded-full border border-border bg-surface-sunken pl-10 pr-4 text-sm placeholder:text-text-faint focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/40"
        />
      </form>
        </>
      ) : (
        <div className="flex-1" />
      )}

      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-3">
        <LiveRefresh branchId={activeBranchId} />
        <div className="relative">
          <Building2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
          <label htmlFor="branch-switcher" className="sr-only">
            Branch
          </label>
          <select
            id="branch-switcher"
            name="branch"
            defaultValue={activeBranchId ?? "all"}
            onChange={(e) => pickBranch(e.target.value)}
            disabled={switching}
            aria-busy={switching}
            className="h-10 max-w-[8.5rem] appearance-none truncate rounded-full border border-border bg-surface pl-9 pr-3 text-sm font-semibold text-text focus:outline-none focus:ring-2 focus:ring-accent/40 sm:max-w-none sm:pr-8"
          >
            {allowAll && <option value="all">All branches</option>}
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.code})
              </option>
            ))}
          </select>
        </div>

        <Link href="/help" className="hidden rounded-full p-2 text-text-muted hover:bg-blush/40 hover:text-text sm:inline-flex" title="Help" aria-label="Help">
          <CircleHelp className="size-[18px]" aria-hidden />
        </Link>
        <NotificationBell />
        <Link href="/account" className="hidden items-center gap-2.5 rounded-full py-1 pl-1 pr-3 hover:bg-blush/40 sm:flex" title="Your account">
          <Avatar name={user.name} />
          <div className="leading-tight">
            <p className="text-sm font-semibold text-text">{user.name}</p>
            <p className="text-xs text-text-muted">{user.role}</p>
          </div>
        </Link>
        <form action={signOut} onSubmit={forgetDrafts}>
          <button
            type="submit"
            className="inline-flex size-10 items-center justify-center rounded-full text-text-muted hover:bg-blush/50 hover:text-text"
            title="Sign out"
          >
            <LogOut className="size-[18px]" aria-hidden />
            <span className="sr-only">Sign out</span>
          </button>
        </form>
      </div>
    </header>
  );
}
