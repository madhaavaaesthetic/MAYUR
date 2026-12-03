"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { SaveStatus, useAutosave } from "@/components/drafts";
import { rupeesToPaise } from "@/lib/catalog";
import { createPackage, createService, saveCatalogRows, type CatalogRowValues } from "./actions";

export type CatalogRow = {
  id: string;
  code: string;
  name: string;
  group: string;
  note: string | null;
  duration?: number;
  sessions?: string;
  /** Services: the packages built on it. Packages: the treatments in its session plan. */
  links: { id: string; name: string }[];
  gst: number;
  active: boolean;
  prices: Record<string, number | null>;
};

type Branch = { id: string; code: string };
type Edit = { gst: string; active: boolean; duration: string; prices: Record<string, string> };

const rupees = (paise: number | null | undefined) => (paise == null ? "" : String(paise / 100));

function problem(e: Edit, name: string, withDuration: boolean): string | null {
  const gst = Number(e.gst);
  if (e.gst.trim() === "" || !Number.isFinite(gst) || gst < 0 || gst > 40) return `${name}: GST must be 0–40%.`;
  if (withDuration) {
    const m = Number(e.duration);
    if (e.duration.trim() === "" || !Number.isInteger(m) || m < 5 || m > 720) return `${name}: minutes must be 5–720.`;
  }
  for (const v of Object.values(e.prices)) if (Number.isNaN(rupeesToPaise(v))) return `${name}: prices must be in rupees, e.g. 4500 or 4500.50.`;
  return null;
}

/**
 * The Services / Packages table. Every change saves itself a moment after typing stops; only rows that
 * changed are sent.
 */
export function CatalogForm({ kind, rows, branches, editable }: { kind: "service" | "package"; rows: CatalogRow[]; branches: Branch[]; editable: boolean }) {
  const showDuration = kind === "service";
  const [edits, setEdits] = useState<Record<string, Edit>>(() =>
    Object.fromEntries(
      rows.map((r) => [
        r.id,
        { gst: String(r.gst), active: r.active, duration: r.duration == null ? "" : String(r.duration), prices: Object.fromEntries(branches.map((b) => [b.id, rupees(r.prices[b.id])])) },
      ]),
    ),
  );
  const names = Object.fromEntries(rows.map((r) => [r.id, r.name]));
  const set = (id: string, patch: Partial<Edit>) => setEdits((e) => ({ ...e, [id]: { ...e[id]!, ...patch } }));

  const autosave = useAutosave(
    edits,
    (now, before) => {
      // Only the fields and branch prices that changed since the last save.
      const changed: CatalogRowValues[] = [];
      for (const [id, e] of Object.entries(now)) {
        const b = before[id];
        const prices = Object.fromEntries(Object.entries(e.prices).filter(([branch, v]) => v.trim() !== (b?.prices[branch] ?? "").trim()));
        const row: CatalogRowValues = {
          id,
          gst: e.gst !== b?.gst ? Number(e.gst) : undefined,
          active: e.active !== b?.active ? e.active : undefined,
          duration: showDuration && e.duration !== b?.duration ? Number(e.duration) : undefined,
          prices,
        };
        if (row.gst !== undefined || row.active !== undefined || row.duration !== undefined || Object.keys(prices).length) changed.push(row);
      }
      return changed.length ? saveCatalogRows(kind, changed) : Promise.resolve({});
    },
    {
      enabled: editable,
      validate: (all) => {
        for (const [id, e] of Object.entries(all)) {
          const p = problem(e, names[id] ?? "A row", showDuration);
          if (p) return p;
        }
        return null;
      },
    },
  );

  let lastGroup = "";
  return (
    <div>
      {editable && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2.5">
          <p className="text-xs text-text-muted">Prices are what the patient pays, including GST. Leave a price empty if the branch doesn&apos;t offer it.</p>
          <SaveStatus autosave={autosave} />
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
              const e = edits[r.id]!;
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
                    <a
                      href={showDuration ? `/catalog/services/${r.id}` : `/catalog/packages/${r.id}`}
                      className="font-semibold text-text hover:text-peacock hover:underline"
                      title={showDuration ? "Protocol, preparation and aftercare (SOP)" : "Session plan and treatments"}
                    >
                      {r.name}
                    </a>
                    <span className="ml-2 font-mono text-[11px] text-text-faint">{r.code}</span>
                    {r.note && <p className="mt-0.5 max-w-md text-xs text-text-muted">{r.note}</p>}
                    <p className="mt-0.5 max-w-md text-xs text-text-muted">
                      {showDuration ? "In packages: " : "Treatment: "}
                      {r.links.length ? (
                        r.links.map((l, i) => (
                          <span key={l.id}>
                            {i > 0 && ", "}
                            <a href={showDuration ? `/catalog/packages/${l.id}` : `/catalog/services/${l.id}`} className="text-peacock hover:underline">
                              {l.name}
                            </a>
                          </span>
                        ))
                      ) : (
                        <span className={showDuration ? "" : "font-semibold text-destructive"}>{showDuration ? "none" : "none yet: open the session plan to add it"}</span>
                      )}
                    </p>
                  </td>
                  <td className="px-3 py-2">
                    {showDuration ? (
                      <Input type="number" min={5} max={720} value={e.duration} onChange={(ev) => set(r.id, { duration: ev.target.value })} disabled={!editable} className="h-9 w-20" aria-label={`${r.name} minutes`} />
                    ) : (
                      <a href={`/catalog/packages/${r.id}`} className={buttonClass("secondary", "xs", "mt-2")} title="Edit the session plan">
                        {r.sessions} ›
                      </a>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <Input type="number" step="0.01" min={0} max={40} value={e.gst} onChange={(ev) => set(r.id, { gst: ev.target.value })} disabled={!editable} className="h-9 w-20" aria-label={`${r.name} GST`} />
                  </td>
                  {branches.map((b) => (
                    <td key={b.id} className="px-3 py-2">
                      <Input
                        inputMode="decimal"
                        placeholder="—"
                        value={e.prices[b.id] ?? ""}
                        onChange={(ev) => set(r.id, { prices: { ...e.prices, [b.id]: ev.target.value } })}
                        disabled={!editable}
                        className="h-9 w-28 text-right tabular-nums"
                        aria-label={`${r.name} price at ${b.code}`}
                      />
                    </td>
                  ))}
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={e.active}
                      onChange={(ev) => set(r.id, { active: ev.target.checked })}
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
    </div>
  );
}

// ───────────── New service / New package ─────────────

type Option = { id: string; name: string };

export function NewCatalogItem({
  kind,
  categories,
  services,
  branches,
}: {
  kind: "service" | "package";
  categories: Option[];
  services: (Option & { category: string; duration: number; gst: number })[];
  branches: Branch[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [serviceId, setServiceId] = useState("");
  const [duration, setDuration] = useState("30");
  const [sessions, setSessions] = useState("6");
  const [gap, setGap] = useState("30");
  const [validity, setValidity] = useState("");
  const [gst, setGst] = useState("18");
  const [prices, setPrices] = useState<Record<string, string>>({});
  const svc = services.find((s) => s.id === serviceId);

  const reset = () => {
    setName("");
    setServiceId("");
    setPrices({});
    setError(null);
  };

  const submit = () =>
    start(async () => {
      setError(null);
      const res =
        kind === "service"
          ? await createService({ name, categoryId, duration: Number(duration), gst: Number(gst), prices })
          : await createPackage({
              name,
              serviceId,
              sessions: Number(sessions),
              gapDays: Number(gap),
              validityDays: validity.trim() ? Number(validity) : null,
              gst: Number(gst),
              prices,
            });
      if (res.error && !res.id) {
        setError(res.error);
        return;
      }
      reset();
      setOpen(false);
      if (res.error) setError(res.error);
      router.refresh();
    });

  if (!open)
    return (
      <div className="mb-4 flex flex-col items-end gap-2">
        <button type="button" onClick={() => setOpen(true)} className={buttonClass("primary", "sm")}>
          <Plus className="size-4" aria-hidden /> {kind === "service" ? "New service" : "New package"}
        </button>
        {error && <FormMessage>{error}</FormMessage>}
      </div>
    );

  return (
    <div className="mb-5 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold text-text">{kind === "service" ? "New service (treatment)" : "New package"}</h2>
        <button type="button" onClick={() => (reset(), setOpen(false))} className="rounded p-1 text-text-muted hover:text-text" title="Close">
          <X className="size-4" aria-hidden />
          <span className="sr-only">Close</span>
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {kind === "package" && (
          <Field label="Treatment" htmlFor="nc-svc" required hint="Every session of the package is this treatment. Change the plan later if needed." className="sm:col-span-2">
            <Select
              id="nc-svc"
              value={serviceId}
              required
              onChange={(e) => {
                const s = services.find((x) => x.id === e.target.value);
                setServiceId(e.target.value);
                if (s) {
                  setGst(String(s.gst));
                  if (!name.trim()) setName(`${s.name} – ${sessions} sessions`);
                }
              }}
            >
              <option value="">Choose…</option>
              {[...new Set(services.map((s) => s.category))].map((c) => (
                <optgroup key={c} label={c}>
                  {services
                    .filter((s) => s.category === c)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </Select>
          </Field>
        )}
        <Field label="Name" htmlFor="nc-name" required className="sm:col-span-2">
          <Input id="nc-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required placeholder={kind === "service" ? "e.g. Microneedling" : "e.g. PRP Hair Therapy – 6 sessions"} />
        </Field>
        {kind === "service" ? (
          <>
            <Field label="Category" htmlFor="nc-cat" required>
              <Select id="nc-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Minutes" htmlFor="nc-min" required>
              <Input id="nc-min" type="number" min={5} max={720} value={duration} onChange={(e) => setDuration(e.target.value)} />
            </Field>
          </>
        ) : (
          <>
            <Field label="Sessions" htmlFor="nc-ses" required>
              <Input id="nc-ses" type="number" min={1} max={100} value={sessions} onChange={(e) => setSessions(e.target.value)} />
            </Field>
            <Field label="Days between sessions" htmlFor="nc-gap" required>
              <Input id="nc-gap" type="number" min={0} max={365} value={gap} onChange={(e) => setGap(e.target.value)} />
            </Field>
            <Field label="Valid for (days)" htmlFor="nc-val" hint="Empty: no expiry.">
              <Input id="nc-val" type="number" min={1} max={3650} value={validity} onChange={(e) => setValidity(e.target.value)} />
            </Field>
          </>
        )}
        <Field label="GST %" htmlFor="nc-gst" required>
          <Input id="nc-gst" type="number" step="0.01" min={0} max={40} value={gst} onChange={(e) => setGst(e.target.value)} />
        </Field>
        {branches.map((b) => (
          <Field key={b.id} label={`${b.code} price ₹`} htmlFor={`nc-p-${b.id}`} hint="Incl. GST. Empty: not offered.">
            <Input id={`nc-p-${b.id}`} inputMode="decimal" value={prices[b.id] ?? ""} onChange={(e) => setPrices((p) => ({ ...p, [b.id]: e.target.value }))} className="text-right tabular-nums" />
          </Field>
        ))}
        <div className="flex flex-wrap items-center justify-end gap-3 sm:col-span-2 lg:col-span-4">
          {error && <FormMessage>{error}</FormMessage>}
          {kind === "package" && svc && (
            <p className="mr-auto text-xs text-text-muted">
              Creates {sessions || "?"} × {svc.name}, {gap || 0} days apart. {Object.values(prices).some((p) => p.trim()) ? "" : "Stays inactive until it has a price."}
            </p>
          )}
          <Button type="submit" pending={pending} disabled={!name.trim() || (kind === "package" && !serviceId)}>
            {pending ? "Adding…" : kind === "service" ? "Add service" : "Add package"}
          </Button>
        </div>
      </form>
    </div>
  );
}
