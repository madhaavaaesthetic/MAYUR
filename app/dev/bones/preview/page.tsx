import { notFound } from "next/navigation";
import { PageSkeleton } from "@/components/skeletons/page-skeleton";
import type { SkeletonName } from "@/components/skeletons/fixtures";

export const dynamic = "force-dynamic";

/** Development only: shows one captured skeleton (?name=admin-list) inside the shell, to eyeball the bones. */
export default async function BonesPreview({ searchParams }: { searchParams: Promise<{ name?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const name = ((await searchParams).name ?? "admin-list") as SkeletonName;
  const portal = name.startsWith("portal");
  return portal ? (
    <div className="min-h-screen bg-shell">
      <div className="h-[57px] border-b border-border bg-surface" />
      <main className="mx-auto flex max-w-2xl flex-col gap-5 px-4 py-5">
        <PageSkeleton name={name} />
      </main>
    </div>
  ) : (
    <div className="flex min-h-screen bg-canvas">
      <div className="hidden w-[248px] shrink-0 bg-sidebar md:block" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="h-16 shrink-0 border-b border-border bg-surface" />
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 md:px-8 md:py-8">
          <PageSkeleton name={name} />
        </main>
      </div>
    </div>
  );
}
