import { notFound } from "next/navigation";
import { CaptureSlot } from "@/components/skeletons/capture";
import { PORTAL_FIXTURES } from "@/components/skeletons/fixtures";

export const dynamic = "force-dynamic";

/** Development only: patient-portal skeleton layouts in the portal's column (max-w-2xl, px-4). */
export default function PortalBonesPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="min-h-screen bg-shell">
      <div className="h-[57px]" aria-hidden />
      <main className="mx-auto flex max-w-2xl flex-col gap-5 px-4 py-5">
        {Object.entries(PORTAL_FIXTURES).map(([name, Fixture]) => (
          <CaptureSlot key={name} name={name}>
            <Fixture />
          </CaptureSlot>
        ))}
      </main>
    </div>
  );
}
