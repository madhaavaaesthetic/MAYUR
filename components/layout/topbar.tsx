"use client";

import Link from "next/link";
import { useRef } from "react";
import { Building2, CircleHelp, LogOut, Search } from "lucide-react";
import { Avatar } from "@/components/ui/card";
import { LiveRefresh } from "./live-refresh";
import { NotificationBell } from "./notification-bell";
import { switchBranch } from "@/app/(admin)/actions";
import { signOut } from "@/app/(auth)/login/actions";

type Branch = { id: string; code: string; name: string };

export function Topbar({
  branches,
  activeBranchId,
  allowAll,
  user,
}: {
  branches: Branch[];
  activeBranchId: string | null;
  allowAll: boolean;
  user: { name: string; role: string };
}) {
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <header className="glass sticky top-0 z-20 flex h-16 items-center gap-4 border-b border-border !border-x-0 !border-t-0 px-4 md:px-8">
      <form action="/patients" className="relative w-full max-w-md" role="search">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
        <label htmlFor="global-search" className="sr-only">
          Search patients
        </label>
        <input
          id="global-search"
          name="q"
          placeholder="Search name, phone, MAY- patient no. or MA- booking ref"
          className="h-10 w-full rounded-full border border-border bg-surface-sunken pl-10 pr-4 text-sm placeholder:text-text-faint focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/40"
        />
      </form>

      <div className="ml-auto flex items-center gap-3">
        <LiveRefresh branchId={activeBranchId} />
        <form ref={formRef} action={switchBranch} className="relative">
          <Building2 className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden />
          <label htmlFor="branch-switcher" className="sr-only">
            Branch
          </label>
          <select
            id="branch-switcher"
            name="branch"
            defaultValue={activeBranchId ?? "all"}
            onChange={() => formRef.current?.requestSubmit()}
            className="h-10 appearance-none rounded-full border border-border bg-surface pl-9 pr-8 text-sm font-semibold text-text focus:outline-none focus:ring-2 focus:ring-accent/40"
          >
            {allowAll && <option value="all">All branches</option>}
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.code})
              </option>
            ))}
          </select>
        </form>

        <Link href="/help" className="rounded-full p-2 text-text-muted hover:bg-blush/40 hover:text-text" title="Help" aria-label="Help">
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
        <form action={signOut}>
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
