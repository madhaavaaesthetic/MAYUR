"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BellRing, ClipboardCheck, Fingerprint, Wrench, X } from "lucide-react";
import Link from "@/components/ui/link";
import { Button, buttonClass } from "@/components/ui/button";
import { checkIn } from "@/app/(admin)/hr/actions";
import { tickMyChecklist } from "@/app/(admin)/workday-actions";
import type { NewTask, WorkdayCard } from "@/lib/workday";

const read = (key: string): string[] => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]") as string[];
  } catch {
    return [];
  }
};
const write = (key: string, ids: string[]) => {
  try {
    localStorage.setItem(key, JSON.stringify(ids.slice(-60)));
  } catch {
    /* private mode: the card just shows again next page */
  }
};

/**
 * Start of the working day, for every role: punch in, tick your part of the clinic checklist, check the
 * machines (operators). Each is its own card in the top-right corner; Done does the work where it can and
 * the card goes away. A task sent to you pops up in the middle of the screen until you acknowledge it.
 */
export function Workday({ staffId, cards, newTasks }: { staffId: string; cards: WorkdayCard[]; newTasks: NewTask[] }) {
  const router = useRouter();
  const dismissKey = `mayur:workday:${staffId}`;
  const ackKey = `mayur:task-ack:${staffId}`;
  const [mounted, setMounted] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [acked, setAcked] = useState<string[]>([]);
  useEffect(() => {
    setDismissed(read(dismissKey));
    setAcked(read(ackKey));
    setMounted(true);
  }, [dismissKey, ackKey]);

  const dismiss = (id: string) => {
    const next = [...dismissed, id];
    setDismissed(next);
    write(dismissKey, next);
  };
  const ack = (id: string) => {
    const next = [...acked, id];
    setAcked(next);
    write(ackKey, next);
  };

  if (!mounted) return null;
  const shown = cards.filter((c) => !dismissed.includes(c.id));
  const task = newTasks.find((t) => !acked.includes(t.id));

  return (
    <>
      {shown.length > 0 && (
        <div className="fixed right-3 top-20 z-30 flex w-[min(360px,calc(100vw-24px))] flex-col gap-2 print:hidden" aria-label="Start of day" role="region">
          {shown.map((c) => (
            <Card key={c.id} card={c} onDone={() => (dismiss(c.id), router.refresh())} onClose={() => dismiss(c.id)} />
          ))}
        </div>
      )}
      {task && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4 print:hidden" role="dialog" aria-modal="true" aria-labelledby="new-task-title">
          <div className="w-full max-w-md rounded-[var(--radius-card)] border border-border bg-surface p-6 shadow-[var(--shadow-pop)]">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary">
              <BellRing className="size-4" aria-hidden /> {task.urgent ? "Urgent task received" : "Task received"}
            </p>
            <h2 id="new-task-title" className="mt-2 text-lg font-semibold text-text">
              {task.title}
            </h2>
            {task.patient && <p className="mt-1 text-sm text-text-muted">Patient: {task.patient}</p>}
            <p className="mt-3 text-sm text-text">Please attend to it.</p>
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => ack(task.id)}>
                Later
              </Button>
              <Link href={`/tasks/${task.id}`} onClick={() => ack(task.id)} className={buttonClass("primary", "sm")}>
                Open task
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Card({ card, onDone, onClose }: { card: WorkdayCard; onDone: () => void; onClose: () => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(card.kind === "checklist" ? card.items.map((i) => i.templateId) : []));

  const done = () =>
    start(async () => {
      setError(null);
      if (card.kind === "attendance") {
        const res = await checkIn(card.branchId);
        // Already checked in (another tab, or the HR page) also means this card is finished.
        if (res.error && !/already checked in/i.test(res.error)) return setError(res.error);
      } else if (card.kind === "checklist") {
        if (!picked.size) return setError("Tick what you've finished, or close this for now.");
        const res = await tickMyChecklist({ branchId: card.branchId, kind: card.checklist, templateIds: [...picked] });
        if (res.error) return setError(res.error);
      }
      onDone();
    });

  const Icon = card.kind === "attendance" ? Fingerprint : card.kind === "checklist" ? ClipboardCheck : Wrench;
  const title =
    card.kind === "attendance"
      ? "Punch in for today"
      : card.kind === "checklist"
        ? card.checklist === "opening"
          ? "Your opening checklist"
          : "Your closing checklist"
        : "Machine check before the first session";

  return (
    <div className="rounded-[var(--radius-card)] border border-primary/30 bg-surface p-4 text-sm shadow-[var(--shadow-pop)]">
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-text">{title}</p>
          {card.kind === "attendance" && <p className="mt-0.5 text-text-muted">You haven&apos;t punched in at {card.branchName} yet.</p>}
          {card.kind === "checklist" && (
            <ul className="mt-2 flex flex-col gap-1.5">
              {card.items.map((i) => (
                <li key={i.templateId}>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-[var(--color-primary)]"
                      checked={picked.has(i.templateId)}
                      onChange={(e) =>
                        setPicked((s) => {
                          const n = new Set(s);
                          if (e.target.checked) n.add(i.templateId);
                          else n.delete(i.templateId);
                          return n;
                        })
                      }
                    />
                    <span>{i.label}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {card.kind === "equipment" && (
            <p className="mt-0.5 text-text-muted">
              Not checked today: {card.machines.map((m) => m.name).join(", ")}.{" "}
              <Link href="/operations" className="font-semibold text-peacock underline">
                Open machine checks
              </Link>
            </p>
          )}
          {error && <p className="mt-2 text-xs text-status-no-show">{error}</p>}
          <div className="mt-3 flex gap-2">
            <Button type="button" size="sm" onClick={card.kind === "equipment" ? onClose : done} pending={pending}>
              {card.kind === "attendance" ? (pending ? "Punching in…" : "Punch in · Done") : "Done"}
            </Button>
          </div>
        </div>
        <button type="button" onClick={onClose} className="rounded p-1 text-text-muted hover:bg-shell" aria-label="Hide for now">
          <X className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
