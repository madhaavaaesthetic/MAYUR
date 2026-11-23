import { notFound } from "next/navigation";
import { CaptureSlot } from "@/components/skeletons/capture";
import { ADMIN_FIXTURES } from "@/components/skeletons/fixtures";

export const dynamic = "force-dynamic";

/**
 * Development only: staff-app skeleton layouts inside a copy of the app shell (248px sidebar from md,
 * 64px top bar, same <main> padding) so captured bones match real page widths. `pnpm bones` reads this.
 */
export default function AdminBonesPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="flex min-h-screen bg-canvas">
      <div className="hidden w-[248px] shrink-0 md:block" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="h-16 shrink-0" aria-hidden />
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 md:px-8 md:py-8">
          {Object.entries(ADMIN_FIXTURES).map(([name, Fixture]) => (
            <CaptureSlot key={name} name={name}>
              <Fixture />
            </CaptureSlot>
          ))}
        </main>
      </div>
    </div>
  );
}
