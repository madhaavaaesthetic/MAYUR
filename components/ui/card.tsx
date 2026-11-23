import { Inbox } from "lucide-react";
import { cn, initials } from "@/lib/utils";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("rounded-[var(--radius-card)] border border-border bg-surface shadow-[var(--shadow-card)]", className)}
      {...props}
    />
  );
}

/**
 * Card title row. `eyebrow` (kept as the prop name for existing call sites) is shown as a plain
 * description line under the title: it explains the card in ordinary words instead of a shouted label.
 */
/** One- or two-word category tags ("History", "Privacy") repeat the title; real descriptions and SOP refs stay. */
const isCategoryTag = (s?: string) => !!s && s.trim().split(/\s+/).length <= 2 && !/[\d·→(),.;:]/.test(s);

export function CardHeader({ title, eyebrow, description, actions }: { title: React.ReactNode; eyebrow?: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  const sub = description ?? (isCategoryTag(eyebrow) ? undefined : eyebrow);
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-border px-5 py-4">
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="text-base font-semibold leading-snug text-text text-balance">{title}</h2>
        {sub && <p className="mt-0.5 text-[13px] leading-snug text-text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Badge({
  tone = "neutral",
  className,
  children,
}: {
  tone?: "neutral" | "info" | "success" | "warning" | "danger" | "gold";
  className?: string;
  children: React.ReactNode;
}) {
  const tones = {
    neutral: "bg-surface-sunken text-text-muted",
    info: "bg-primary-tint text-peacock-deep",
    success: "bg-status-completed-tint text-status-completed",
    warning: "bg-status-scheduled-tint text-status-scheduled",
    danger: "bg-status-no-show-tint text-status-no-show",
    gold: "bg-surface text-cocoa border border-gold",
  };
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", tones[tone], className)}>
      {children}
    </span>
  );
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  const letters = initials(name);
  return (
    <span
      aria-hidden
      className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-blush text-[13px] font-semibold text-cocoa", className)}
    >
      {letters}
    </span>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 flex size-14 items-center justify-center rounded-full bg-blush/70 text-primary" aria-hidden>
        <Inbox className="size-6" />
      </div>
      <p className="font-display text-lg text-text">{title}</p>
      {children && <p className="mt-1 max-w-sm text-sm text-text-muted">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Page title. `eyebrow` (where you are, e.g. "Operations · Berhampur") reads as a quiet line under the title. */
export function PageHeader({
  eyebrow,
  description,
  title,
  actions,
  back,
}: {
  eyebrow?: string;
  description?: React.ReactNode;
  title: string;
  actions?: React.ReactNode;
  /** A <BackLink>, shown above the title. */
  back?: React.ReactNode;
}) {
  const sub = description ?? eyebrow;
  return (
    <>
      {back && <div className="mb-2">{back}</div>}
      <PageHeaderRow sub={sub} title={title} actions={actions} />
    </>
  );
}

function PageHeaderRow({ sub, title, actions }: { sub?: React.ReactNode; title: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="font-display text-[28px] leading-tight text-text text-balance">{title}</h1>
        {sub && <p className="mt-1 text-sm text-text-muted">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
