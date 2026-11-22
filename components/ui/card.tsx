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

export function CardHeader({ title, eyebrow, actions }: { title: React.ReactNode; eyebrow?: string; actions?: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2 className="text-base font-semibold text-text">{title}</h2>
      </div>
      {actions}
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
    info: "bg-[#E3EEF9] text-peacock-deep",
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

export function PageHeader({ eyebrow, title, actions }: { eyebrow?: string; title: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="font-display text-[28px] leading-tight text-text">{title}</h1>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
