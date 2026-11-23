/**
 * Layout fixtures for boneyard skeletons. They are never shown to people: `npx boneyard-js build`
 * renders them on /dev/bones, snapshots their boxes into bones/registry.js, and loading.tsx files then
 * draw those bones while a page's data loads. Built from the real UI primitives so the bones line up.
 */
import { Avatar, Badge, Card, CardHeader, PageHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";

const Line = ({ w = "w-40", className = "" }: { w?: string; className?: string }) => <span className={`block h-3.5 rounded-full bg-surface-sunken ${w} ${className}`} />;
const Block = ({ className }: { className: string }) => <div className={`rounded-[var(--radius-control)] bg-surface-sunken ${className}`} />;
const Btn = ({ label = "Action", variant = "primary" }: { label?: string; variant?: "primary" | "secondary" }) => <span className={buttonClass(variant, "sm")}>{label}</span>;

function Tabs({ n = 5 }: { n?: number }) {
  return (
    <div className="mb-5 flex flex-wrap gap-x-1 border-b border-border">
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className="px-3 py-2 text-sm font-semibold">
          Tab name {i + 1}
        </span>
      ))}
    </div>
  );
}

function Rows({ n = 6, avatar = false }: { n?: number; avatar?: boolean }) {
  return (
    <ul className="divide-y divide-border">
      {Array.from({ length: n }, (_, i) => (
        <li key={i} className="flex items-center gap-3 px-5 py-3">
          {avatar && <Avatar name="A B" />}
          <div className="min-w-0 flex-1">
            <p className="w-fit text-sm font-semibold">{i % 2 ? "Patient name here" : "A longer patient or item name"}</p>
            <p className="mt-1 w-fit text-xs text-text-muted">{i % 3 ? "Secondary details · detail" : "Details · more"}</p>
          </div>
          <Badge>Status</Badge>
        </li>
      ))}
    </ul>
  );
}

function Fields({ n = 6, cols = 2 }: { n?: number; cols?: number }) {
  return (
    <div className={`grid gap-4 p-5 ${cols === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex flex-col gap-1.5">
          <span className="w-fit text-[13px] font-semibold">Field label</span>
          <Block className="h-10 w-full" />
        </div>
      ))}
    </div>
  );
}

/** Lists: patients, enquiries, bills, tasks, follow-ups, reports. */
export function ListFixture() {
  return (
    <div>
      <PageHeader title="Page title" eyebrow="Section · Branch" actions={<Btn label="Add new" />} />
      <Tabs n={4} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-4">
          <Block className="h-10 w-full max-w-md" />
          <Block className="h-10 w-36" />
        </div>
        <Rows n={8} avatar />
      </Card>
    </div>
  );
}

/** Record pages: patient, appointment, enquiry, product, machine. */
export function DetailFixture() {
  return (
    <div>
      <span className={buttonClass("ghost", "sm", "-ml-2 mb-2")}>Back</span>
      <PageHeader title="Record name" eyebrow="Record type · reference" actions={<Btn label="Main action" />} />
      <div className="grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title={<span>Details</span>} />
            <Fields n={6} />
          </Card>
          <Card>
            <CardHeader title={<span>History</span>} />
            <Rows n={4} />
          </Card>
        </div>
        <div className="flex flex-col gap-5">
          <Card>
            <CardHeader title={<span>Summary</span>} />
            <Rows n={3} />
          </Card>
          <Card>
            <CardHeader title={<span>Actions</span>} />
            <div className="flex flex-wrap gap-2 p-5">
              <Btn label="First action" />
              <Btn label="Second" variant="secondary" />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

/** Dashboard: money tiles, my work, panels. */
export function DashboardFixture() {
  return (
    <div>
      <PageHeader title="Good morning" eyebrow="Dashboard · Branch" actions={<Btn label="Book appointment" />} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Block key={i} className="h-[92px] w-full" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title={<span>Today&apos;s appointments</span>} />
          <Rows n={5} avatar />
        </Card>
        <Card>
          <CardHeader title={<span>Recent patients</span>} />
          <Rows n={5} avatar />
        </Card>
      </div>
    </div>
  );
}

/** Appointments calendar (day board). */
export function CalendarFixture() {
  return (
    <div>
      <PageHeader title="Appointments" eyebrow="Branch · 0 appointments" actions={<Btn label="Book appointment" />} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Btn label="Today" variant="secondary" />
        <Block className="h-9 w-40" />
        <span className="font-display text-xl">Weekday, 00 Month 2026</span>
        <span className="ml-auto flex gap-2">
          <Btn label="Day" variant="secondary" />
          <Btn label="Week" variant="secondary" />
          <Btn label="Month" variant="secondary" />
        </span>
      </div>
      <Card className="overflow-hidden">
        <div className="grid grid-cols-[64px_repeat(3,1fr)] border-b border-border">
          <span />
          {[0, 1, 2].map((i) => (
            <span key={i} className="px-3 py-3 text-sm font-semibold">
              Doctor name
            </span>
          ))}
        </div>
        {Array.from({ length: 9 }, (_, r) => (
          <div key={r} className="grid h-14 grid-cols-[64px_repeat(3,1fr)] border-b border-border">
            <span className="px-3 pt-2 text-xs text-text-muted">10:00</span>
            {[0, 1, 2].map((c) => (
              <span key={c} className="border-l border-border p-1.5">
                {(r + c) % 3 === 0 && <Block className="h-full w-full" />}
              </span>
            ))}
          </div>
        ))}
      </Card>
    </div>
  );
}

/** Tabbed workspaces: operations, quality, pharmacy, HR, incentives, settings. */
export function TabsFixture() {
  return (
    <div>
      <PageHeader title="Workspace" eyebrow="Section · Branch" />
      <Tabs n={6} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader title={<span>Form title</span>} eyebrow="What this card is for, in one line" />
          <Fields n={4} />
          <div className="flex justify-end px-5 pb-5">
            <Btn label="Save" />
          </div>
        </Card>
        <Card>
          <CardHeader title={<span>Register</span>} />
          <Rows n={6} />
        </Card>
      </div>
    </div>
  );
}

/** Full forms: new patient, new invoice, new appointment, treatment record. */
export function FormFixture() {
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="New record" eyebrow="Section" />
      <div className="flex flex-col gap-5">
        <Card>
          <CardHeader title={<span>Basic details</span>} />
          <Fields n={6} />
        </Card>
        <Card>
          <CardHeader title={<span>More details</span>} />
          <Fields n={4} />
        </Card>
        <div className="flex justify-end gap-2">
          <Btn label="Cancel" variant="secondary" />
          <Btn label="Save" />
        </div>
      </div>
    </div>
  );
}

/** Invoice / quotation / credit note view. */
export function InvoiceFixture() {
  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
      <Card className="p-8">
        <div className="mb-8 flex justify-between gap-6">
          <div className="flex flex-col gap-2">
            <Block className="h-12 w-36" />
            <Line w="w-56" />
            <Line w="w-72" />
          </div>
          <div className="flex flex-col items-end gap-2">
            <span className="font-display text-2xl">Tax Invoice</span>
            <Line w="w-32" />
          </div>
        </div>
        <div className="flex flex-col gap-3 border-y border-border py-5">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex justify-between gap-4">
              <Line w="w-64" />
              <Line w="w-24" />
            </div>
          ))}
        </div>
        <div className="ml-auto mt-5 flex w-64 flex-col gap-2">
          <Line w="w-full" />
          <Line w="w-full" />
          <Line w="w-full" />
        </div>
      </Card>
      <div className="flex flex-col gap-5">
        <Card>
          <CardHeader title={<span>Take payment</span>} />
          <Fields n={2} cols={2} />
          <div className="flex justify-end px-5 pb-5">
            <Btn label="Record payment" />
          </div>
        </Card>
        <Card>
          <CardHeader title={<span>Payments</span>} />
          <Rows n={2} />
        </Card>
      </div>
    </div>
  );
}

/** Patient portal home. */
export function PortalHomeFixture() {
  return (
    <div className="flex flex-col gap-5">
      <Block className="h-[124px] w-full rounded-[var(--radius-card)]" />
      <div className="grid grid-cols-2 gap-3">
        {Array.from({ length: 4 }, (_, i) => (
          <Block key={i} className="h-[84px] w-full" />
        ))}
      </div>
      <Card>
        <CardHeader title={<span>Next visit</span>} />
        <div className="flex flex-col gap-2 p-5">
          <Line w="w-56" />
          <Line w="w-40" />
        </div>
      </Card>
      <Card>
        <CardHeader title={<span>Latest updates</span>} />
        <Rows n={3} />
      </Card>
    </div>
  );
}

/** Patient portal lists: visits, bills, treatments, shop, notifications. */
export function PortalListFixture() {
  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-2xl">Page title</h1>
      <Card>
        <CardHeader title={<span>Section</span>} />
        <Rows n={4} />
      </Card>
      <Card>
        <CardHeader title={<span>Section</span>} />
        <Rows n={3} />
      </Card>
    </div>
  );
}

export const ADMIN_FIXTURES = {
  "admin-list": ListFixture,
  "admin-detail": DetailFixture,
  "admin-dashboard": DashboardFixture,
  "admin-calendar": CalendarFixture,
  "admin-tabs": TabsFixture,
  "admin-form": FormFixture,
  "admin-invoice": InvoiceFixture,
} as const;

export const PORTAL_FIXTURES = {
  "portal-home": PortalHomeFixture,
  "portal-list": PortalListFixture,
} as const;

export type SkeletonName = keyof typeof ADMIN_FIXTURES | keyof typeof PORTAL_FIXTURES;
