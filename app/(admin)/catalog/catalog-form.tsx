"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage, Input } from "@/components/ui/form";
import type { CatalogState } from "./actions";

export type CatalogRow = {
  id: string;
  code: string;
  name: string;
  group: string;
  note: string | null;
  duration?: number;
  sessions?: string;
  gst: number;
  active: boolean;
  prices: Record<string, number | null>;
};

const rupees = (paise: number | null | undefined) => (paise == null ? "" : String(paise / 100));

export function CatalogForm({
  action,
  rows,
  branches,
  editable,
  showDuration,
}: {
  action: (state: CatalogState, formData: FormData) => Promise<CatalogState>;
  rows: CatalogRow[];
  branches: { id: string; code: string }[];
  editable: boolean;
  showDuration: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  let lastGroup = "";

  return (
    <form action={formAction} noValidate>
      {(state.error || state.ok) && (
        <div className="p-4 pb-0">
          <FormMessage tone={state.error ? "error" : "success"}>{state.error ?? state.ok}</FormMessage>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-surface-sunken text-left">
            <tr className="eyebrow !text-[11px]">
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-3 py-3 font-semibold">{showDuration ? "Minutes" : "Sessions"}</th>
              <th className="px-3 py-3 font-semibold">GST %</th>
              {branches.map((b) => (
                <th key={b.id} className="px-3 py-3 text-right font-semibold">
                  {b.code} ₹
                </th>
              ))}
              <th className="px-3 py-3 font-semibold">Active</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const header = r.group !== lastGroup;
              lastGroup = r.group;
              return [
                header && (
                  <tr key={`${r.group}-h`} className="bg-shell">
                    <td colSpan={4 + branches.length} className="px-4 pb-1.5 pt-3 text-xs font-semibold uppercase tracking-wider text-text-muted">
                      {r.group}
                    </td>
                  </tr>
                ),
                <tr key={r.id} className="border-t border-border align-top">
                  <td className="px-4 py-2.5">
                    <input type="hidden" name="id" value={r.id} />
                    {showDuration ? (
                      <a href={`/catalog/services/${r.id}`} className="font-semibold text-text hover:text-peacock hover:underline" title="Protocol, preparation and aftercare (SOP)">
                        {r.name}
                      </a>
                    ) : (
                      <span className="font-semibold text-text">{r.name}</span>
                    )}
                    <span className="ml-2 font-mono text-[11px] text-text-faint">{r.code}</span>
                    {r.note && <p className="mt-0.5 max-w-md text-xs text-text-muted">{r.note}</p>}
                  </td>
                  <td className="px-3 py-2">
                    {showDuration ? (
                      <Input name={`duration_${r.id}`} type="number" defaultValue={r.duration} disabled={!editable} className="h-9 w-20" aria-label={`${r.name} minutes`} />
                    ) : (
                      <a href={`/catalog/packages/${r.id}`} className="inline-block pt-2 font-semibold text-peacock hover:underline" title="Edit the session plan">
                        {r.sessions} ›
                      </a>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <Input name={`gst_${r.id}`} type="number" step="0.01" defaultValue={r.gst} disabled={!editable} className="h-9 w-20" aria-label={`${r.name} GST`} />
                  </td>
                  {branches.map((b) => (
                    <td key={b.id} className="px-3 py-2">
                      <Input
                        name={`price_${r.id}_${b.id}`}
                        inputMode="decimal"
                        placeholder="—"
                        defaultValue={rupees(r.prices[b.id])}
                        disabled={!editable}
                        className="h-9 w-28 text-right tabular-nums"
                        aria-label={`${r.name} price at ${b.code}`}
                      />
                    </td>
                  ))}
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      name={`active_${r.id}`}
                      defaultChecked={r.active}
                      disabled={!editable}
                      className="mt-2.5 size-4 accent-[var(--color-primary)]"
                      aria-label={`${r.name} active`}
                    />
                  </td>
                </tr>,
              ];
            })}
          </tbody>
        </table>
      </div>
      {editable && (
        <div className="flex items-center justify-between gap-4 border-t border-border p-4">
          <p className="text-xs text-text-muted">Prices are what the patient pays, including GST. Leave a price empty if the branch doesn&apos;t offer the service.</p>
          {!pending && (state.ok || state.error) && <span className={state.error ? "text-sm text-destructive" : "text-sm font-semibold text-status-completed"}>{state.error ?? state.ok}</span>}
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save all"}
          </Button>
        </div>
      )}
    </form>
  );
}
