import Link from "@/components/ui/link";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type JourneyStep = { key: string; label: string; owner: string; done: boolean; note?: string; href?: string };

/** SOP 3.1 standard patient journey for one visit: what's done, what's next and who owns it. */
export function JourneyStepper({ steps }: { steps: JourneyStep[] }) {
  const next = steps.findIndex((s) => !s.done);
  return (
    <div className="overflow-x-auto">
      <ol className="flex min-w-max gap-1">
        {steps.map((s, i) => {
          const state = s.done ? "done" : i === next ? "next" : "todo";
          const body = (
            <span
              className={cn(
                "flex min-w-[112px] flex-col gap-0.5 rounded-[var(--radius-control)] border px-2.5 py-2 text-xs",
                state === "done" && "border-status-completed/30 bg-status-completed-tint text-status-completed",
                state === "next" && "border-primary bg-primary-tint text-peacock-deep",
                state === "todo" && "border-border bg-surface text-text-muted",
              )}
            >
              <span className="flex items-center gap-1 font-semibold">
                {s.done ? <Check className="size-3" aria-hidden /> : <span className="tabular-nums">{i + 1}.</span>} {s.label}
              </span>
              <span className="text-[11px] opacity-80">{state === "next" ? `Next · ${s.owner}` : s.owner}</span>
              {s.note && <span className="text-[11px] opacity-80">{s.note}</span>}
            </span>
          );
          return <li key={s.key}>{s.href && !s.done ? <Link href={s.href}>{body}</Link> : body}</li>;
        })}
      </ol>
    </div>
  );
}
