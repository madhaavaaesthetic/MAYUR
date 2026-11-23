"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { COMMISSION_SOURCES, PAYOUT_METHODS, type CommissionSource, type Tier } from "@/config/commissions";
import { formatINR, paiseToRupeesInput, rupeesToPaise } from "@/lib/money";
import { recalculate, recordPayout, saveProfile, saveTarget, setProfileStatus } from "./actions";

type Opt = { id: string; name: string };

function useRun() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; id?: string; count?: number }>, success?: string | ((r: { id?: string; count?: number }) => string), after?: () => void) =>
    start(async () => {
      setError(null);
      setOk(null);
      const res = await fn();
      if (res.error) return setError(res.error);
      if (success) setOk(typeof success === "string" ? success : success(res));
      after?.();
      router.refresh();
    });
  return { error, ok, pending, run };
}

function MultiPick({ label, options, value, onChange, empty }: { label: string; options: Opt[]; value: string[]; onChange: (v: string[]) => void; empty: string }) {
  const [pick, setPick] = useState("");
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold text-text">{label}</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {value.length === 0 && <span className="text-xs text-text-muted">{empty}</span>}
        {value.map((id) => (
          <button key={id} type="button" onClick={() => onChange(value.filter((x) => x !== id))} className="rounded-full bg-surface-sunken px-2.5 py-0.5 text-xs font-semibold hover:line-through" title="Remove">
            {options.find((o) => o.id === id)?.name ?? "—"}
          </button>
        ))}
      </div>
      <Select
        aria-label={`Add to ${label}`}
        value={pick}
        onChange={(e) => {
          if (e.target.value) onChange([...value, e.target.value]);
          setPick("");
        }}
        className="h-9 text-sm"
      >
        <option value="">Add…</option>
        {options
          .filter((o) => !value.includes(o.id))
          .map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
      </Select>
    </div>
  );
}

export type ProfileValues = {
  name: string;
  source: CommissionSource;
  calc: "percent" | "fixed";
  base: "gross" | "net";
  rate: number;
  tiers: Tier[];
  effectiveFrom: string;
  effectiveTo: string | null;
  branchIds: string[];
  refIds: string[];
  roleKeys: string[];
  staffIds: string[];
  notes: string;
};

/** Fixed amounts are entered in rupees and stored in paise; percentages as-is. */
export function ProfileForm({
  id,
  initial,
  branches,
  items,
  roles,
  staff,
  onDone,
}: {
  id: string | null;
  initial: ProfileValues;
  branches: Opt[];
  items: { service: Opt[]; package: Opt[]; product: Opt[] };
  roles: Opt[];
  staff: Opt[];
  onDone?: () => void;
}) {
  const toInput = (calc: string, r: number) => (calc === "fixed" ? paiseToRupeesInput(r) : String(r));
  const [v, setV] = useState(initial);
  const [rate, setRate] = useState(toInput(initial.calc, initial.rate));
  const [tiers, setTiers] = useState(initial.tiers.map((t) => ({ from: paiseToRupeesInput(t.from_paise), rate: toInput(initial.calc, t.rate) })));
  const set = (p: Partial<ProfileValues>) => setV((x) => ({ ...x, ...p }));
  const { error, ok, pending, run } = useRun();
  const kind = v.source.startsWith("package") ? "package" : v.source.startsWith("product") ? "product" : "service";
  const unit = v.calc === "percent" ? "%" : v.source === "package_performance" ? "₹ per session" : "₹ per unit";
  const toRate = (s: string) => (v.calc === "fixed" ? (rupeesToPaise(s) ?? -1) : Number(s));

  return (
    <div className="flex flex-col gap-4">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" htmlFor="cp-n" required>
          <Input id="cp-n" value={v.name} onChange={(e) => set({ name: e.target.value })} maxLength={120} />
        </Field>
        <Field label="Earned on" htmlFor="cp-s" hint={COMMISSION_SOURCES[v.source].who}>
          <Select id="cp-s" value={v.source} onChange={(e) => set({ source: e.target.value as CommissionSource, refIds: [] })}>
            {Object.entries(COMMISSION_SOURCES).map(([k, s]) => (
              <option key={k} value={k}>
                {s.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Type" htmlFor="cp-c">
          <Select id="cp-c" value={v.calc} onChange={(e) => set({ calc: e.target.value as "percent" | "fixed" })}>
            <option value="percent">Percentage of the amount</option>
            <option value="fixed">Fixed amount</option>
          </Select>
        </Field>
        {v.calc === "percent" && (
          <Field label="Of" htmlFor="cp-b" hint="Net = after discount, before GST.">
            <Select id="cp-b" value={v.base} onChange={(e) => set({ base: e.target.value as "gross" | "net" })}>
              <option value="net">Net amount</option>
              <option value="gross">Gross amount (before discount)</option>
            </Select>
          </Field>
        )}
        <Field label={`Rate (${unit})`} htmlFor="cp-r" required>
          <Input id="cp-r" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="From" htmlFor="cp-f">
            <Input id="cp-f" type="date" value={v.effectiveFrom} onChange={(e) => set({ effectiveFrom: e.target.value })} />
          </Field>
          <Field label="Until" htmlFor="cp-t" hint="Empty = open-ended">
            <Input id="cp-t" type="date" value={v.effectiveTo ?? ""} onChange={(e) => set({ effectiveTo: e.target.value || null })} />
          </Field>
        </div>
      </div>

      <fieldset className="rounded-[var(--radius-control)] border border-border p-3">
        <legend className="px-1 text-sm font-semibold">Tiers (optional)</legend>
        <p className="mb-2 text-xs text-text-muted">The rate rises once the person&apos;s month-to-date amount under this profile reaches a level. Leave empty for a flat rate.</p>
        {tiers.map((t, i) => (
          <div key={i} className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            From ₹
            <Input aria-label="From amount" inputMode="decimal" value={t.from} onChange={(e) => setTiers(tiers.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} className="w-32" />
            rate
            <Input aria-label="Tier rate" inputMode="decimal" value={t.rate} onChange={(e) => setTiers(tiers.map((x, j) => (j === i ? { ...x, rate: e.target.value } : x)))} className="w-24" />
            {unit}
            <button type="button" aria-label="Remove tier" onClick={() => setTiers(tiers.filter((_, j) => j !== i))} className="p-1 text-text-muted hover:text-destructive">
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
        ))}
        <Button type="button" size="sm" variant="ghost" onClick={() => setTiers([...tiers, { from: tiers.length ? "" : "0", rate: "" }])}>
          <Plus className="size-4" aria-hidden /> Add tier
        </Button>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <MultiPick label="Branches" options={branches} value={v.branchIds} onChange={(x) => set({ branchIds: x })} empty="All branches" />
        <MultiPick label={kind === "package" ? "Packages" : kind === "product" ? "Products" : "Services"} options={items[kind]} value={v.refIds} onChange={(x) => set({ refIds: x })} empty={`All ${kind}s`} />
        <MultiPick label="Roles" options={roles} value={v.roleKeys} onChange={(x) => set({ roleKeys: x })} empty="All roles" />
        <MultiPick label="Only these people" options={staff} value={v.staffIds} onChange={(x) => set({ staffIds: x })} empty="Anyone matching the roles" />
      </div>
      <Field label="Notes" htmlFor="cp-x">
        <Textarea id="cp-x" rows={2} value={v.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={1000} />
      </Field>
      <Button
        type="button"
        size="sm"
        className="self-end"
        pending={pending}
        onClick={() =>
          run(
            () =>
              saveProfile(id, {
                ...v,
                rate: toRate(rate),
                tiers: tiers.filter((t) => t.from !== "" || t.rate !== "").map((t) => ({ from_paise: rupeesToPaise(t.from) ?? -1, rate: toRate(t.rate) })),
              }),
            id ? "Saved." : "Saved as a draft. Activate it when it is checked.",
            onDone,
          )
        }
      >
        {id ? "Save profile" : "Create profile"}
      </Button>
    </div>
  );
}

export function NewProfile(props: Omit<Parameters<typeof ProfileForm>[0], "id" | "initial">) {
  const [open, setOpen] = useState(false);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  if (!open)
    return (
      <Button type="button" size="sm" onClick={() => setOpen(true)}>
        <Plus className="size-4" aria-hidden /> New incentive profile
      </Button>
    );
  return (
    <ProfileForm
      {...props}
      id={null}
      initial={{ name: "", source: "package_sale", calc: "percent", base: "net", rate: 0, tiers: [], effectiveFrom: today, effectiveTo: null, branchIds: [], refIds: [], roleKeys: [], staffIds: [], notes: "" }}
      onDone={() => setOpen(false)}
    />
  );
}

export function ProfileStatusButtons({ id, status }: { id: string; status: string }) {
  const { error, pending, run } = useRun();
  const next: { s: "active" | "inactive" | "archived" | "draft"; label: string }[] =
    status === "draft" ? [{ s: "active", label: "Activate" }, { s: "archived", label: "Archive" }] : status === "active" ? [{ s: "inactive", label: "Pause" }] : status === "inactive" ? [{ s: "active", label: "Re-activate" }, { s: "archived", label: "Archive" }] : [];
  return (
    <span className="flex flex-wrap items-center gap-2">
      {next.map((n) => (
        <Button key={n.s} type="button" size="sm" variant={n.s === "active" ? "primary" : "secondary"} pending={pending} onClick={() => run(() => setProfileStatus(id, n.s))}>
          {n.label}
        </Button>
      ))}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}

export function RecalcForm({ defaultFrom, defaultTo }: { defaultFrom: string; defaultTo: string }) {
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(defaultTo);
  const { error, ok, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-2">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="flex flex-wrap items-end gap-2">
        <Field label="From" htmlFor="rc-f">
          <Input id="rc-f" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="To" htmlFor="rc-t">
          <Input id="rc-t" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Button type="button" size="sm" variant="secondary" pending={pending} onClick={() => run(() => recalculate(from, to), (r) => `${r.count ?? 0} new entries added.`)}>
          Apply active profiles to this period
        </Button>
      </div>
    </div>
  );
}

export function PayoutForm({ staffId, payablePaise, defaultTo }: { staffId: string; payablePaise: number; defaultTo: string }) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(defaultTo);
  const [method, setMethod] = useState("salary");
  const [ref, setRef] = useState("");
  const { error, ok, pending, run } = useRun();
  if (ok) return <span className="text-xs font-semibold text-status-completed">{ok}</span>;
  if (!open)
    return (
      <Button type="button" size="sm" variant="secondary" disabled={payablePaise <= 0} onClick={() => setOpen(true)}>
        Pay {formatINR(payablePaise)}
      </Button>
    );
  return (
    <div className="flex flex-col gap-2">
      {error && <FormMessage>{error}</FormMessage>}
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Earned up to" htmlFor={`po-t-${staffId}`}>
          <Input id={`po-t-${staffId}`} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label="Paid by" htmlFor={`po-m-${staffId}`}>
          <Select id={`po-m-${staffId}`} value={method} onChange={(e) => setMethod(e.target.value)}>
            {Object.entries(PAYOUT_METHODS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Reference" htmlFor={`po-r-${staffId}`}>
          <Input id={`po-r-${staffId}`} value={ref} onChange={(e) => setRef(e.target.value)} maxLength={120} placeholder="e.g. Nov salary" />
        </Field>
        <Button type="button" size="sm" pending={pending} onClick={() => run(() => recordPayout(staffId, to, method, ref, ""), "Payout recorded.")}>
          Record payout
        </Button>
      </div>
    </div>
  );
}

export function TargetInput({ staffId, month, metric, initialPaise }: { staffId: string; month: string; metric: "sales" | "performed"; initialPaise: number | null }) {
  const [v, setV] = useState(initialPaise == null ? "" : paiseToRupeesInput(initialPaise));
  const { error, ok, pending, run } = useRun();
  return (
    <span className="flex items-center gap-1.5">
      <Input aria-label="Target ₹" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} className="h-9 w-28 text-sm" placeholder="₹" />
      <Button type="button" size="sm" variant="secondary" pending={pending} disabled={v === ""} onClick={() => run(() => saveTarget(staffId, month, metric, rupeesToPaise(v) ?? -1), "Saved")}>
        Set
      </Button>
      {ok && <span className="text-xs text-status-completed">{ok}</span>}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}
