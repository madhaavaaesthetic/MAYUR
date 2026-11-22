import type { Metadata } from "next";
import { Card, CardHeader, PageHeader } from "@/components/ui/card";
import { GUIDES, PORTAL_GUIDE } from "@/config/help";
import { requireStaff } from "@/lib/auth/staff";

export const metadata: Metadata = { title: "Help" };

/** In-app training guide: the signed-in person's role first, then everyone's, then the rest. */
export default async function HelpPage() {
  const ctx = await requireStaff();
  const mine = GUIDES.filter((g) => g.roles.includes(ctx.staff.roleKey));
  const common = GUIDES.filter((g) => g.roles.includes("*"));
  const others = GUIDES.filter((g) => !mine.includes(g) && !common.includes(g));
  const Guide = ({ g }: { g: (typeof GUIDES)[number] }) => (
    <Card id={g.roles[0]}>
      <CardHeader eyebrow="Guide" title={g.role} />
      <div className="flex flex-col gap-4 px-5 pb-5 text-sm">
        <p className="text-text-muted">{g.intro}</p>
        {g.sections.map((s) => (
          <section key={s.title}>
            <h3 className="mb-1 font-semibold">{s.title}</h3>
            <ol className="ml-5 list-decimal space-y-1">
              {s.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </Card>
  );
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow="Help" title="How to use MAYUR" />
      <div className="flex flex-col gap-5">
        {mine.map((g) => (
          <Guide key={g.role} g={g} />
        ))}
        {common.map((g) => (
          <Guide key={g.role} g={g} />
        ))}
        <details className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
          <summary className="cursor-pointer text-sm font-semibold">Guides for other jobs</summary>
          <div className="mt-4 flex flex-col gap-5">
            {others.map((g) => (
              <Guide key={g.role} g={g} />
            ))}
          </div>
        </details>
        <Card>
          <CardHeader eyebrow="Patients" title={PORTAL_GUIDE.title} />
          <ol className="ml-10 list-decimal space-y-1 px-5 pb-5 text-sm">
            {PORTAL_GUIDE.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}
