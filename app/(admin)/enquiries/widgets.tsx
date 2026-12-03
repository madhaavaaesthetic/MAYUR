"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { DraftNotice, sendWithDraft, useDraft } from "@/components/drafts";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { ACTIVITY_KINDS, ENQUIRY_SOURCES, ENQUIRY_STATUSES, LOST_REASONS, type QuoteItem } from "@/config/enquiries";
import { formatINR, paiseToRupeesInput, rupeesToPaise } from "@/lib/money";
import { createEnquiry, linkPatient, logActivity, saveQuotation, setQuotationStatus, updateEnquiry } from "./actions";

type Opt = { id: string; name: string };

function useRun() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; id?: string }>, success?: string, after?: (id?: string) => void) =>
    start(async () => {
      setError(null);
      setOk(null);
      const res = await fn();
      if (res.error) return setError(res.error);
      if (success) setOk(success);
      after?.(res.id);
      router.refresh();
    });
  return { error, ok, pending, run, router };
}

const addDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
};

// ───────────── New enquiry ─────────────

export function EnquiryForm({
  branchId,
  counsellors,
  services,
  me,
  preset,
}: {
  branchId: string;
  counsellors: Opt[];
  services: Opt[];
  me: string;
  preset?: { patientId: string; consultationId: string | null; name: string; phone: string; source: "doctor"; interest?: string };
}) {
  const blank = {
    name: preset?.name ?? "",
    phone: preset?.phone ?? "",
    email: "",
    source: (preset?.source ?? "walk_in") as string,
    interest: preset?.interest ?? "",
    serviceIds: [] as string[],
    counsellorId: counsellors.some((c) => c.id === me) ? me : "",
    nextFollowUp: addDays(1),
    notes: "",
  };
  const [v, setV] = useState(blank);
  const set = (p: Partial<typeof blank>) => setV((x) => ({ ...x, ...p }));
  const { error, ok, pending, run, router } = useRun();
  const [svc, setSvc] = useState("");

  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" htmlFor="eq-n" required>
          <Input id="eq-n" value={v.name} onChange={(e) => set({ name: e.target.value })} maxLength={120} readOnly={!!preset} />
        </Field>
        <Field label="Mobile" htmlFor="eq-p" hint="Needed for the follow-up call.">
          <Input id="eq-p" inputMode="tel" value={v.phone} onChange={(e) => set({ phone: e.target.value })} maxLength={20} readOnly={!!preset} />
        </Field>
        {!preset && (
          <>
            <Field label="Email" htmlFor="eq-e">
              <Input id="eq-e" type="email" value={v.email} onChange={(e) => set({ email: e.target.value })} maxLength={120} />
            </Field>
            <Field label="Came from" htmlFor="eq-s" required>
              <Select id="eq-s" value={v.source} onChange={(e) => set({ source: e.target.value })}>
                {Object.entries(ENQUIRY_SOURCES)
                  .filter(([k]) => k !== "doctor")
                  .map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
              </Select>
            </Field>
          </>
        )}
      </div>
      <Field label="What are they asking about?" htmlFor="eq-i" required hint="Their concern in their words: area, how long, what they tried.">
        <Textarea id="eq-i" rows={2} value={v.interest} onChange={(e) => set({ interest: e.target.value })} maxLength={1000} />
      </Field>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Services of interest" htmlFor="eq-sv">
          <Select id="eq-sv" value={svc} onChange={(e) => setSvc(e.target.value)}>
            <option value="">Choose…</option>
            {services.filter((s) => !v.serviceIds.includes(s.id)).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
        <Button type="button" variant="secondary" size="sm" disabled={!svc} onClick={() => (set({ serviceIds: [...v.serviceIds, svc] }), setSvc(""))}>
          Add
        </Button>
        {v.serviceIds.map((id) => (
          <button key={id} type="button" onClick={() => set({ serviceIds: v.serviceIds.filter((x) => x !== id) })} className="rounded-full bg-surface-sunken px-3 py-1 text-xs font-semibold hover:line-through">
            {services.find((s) => s.id === id)?.name}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Counsellor" htmlFor="eq-c" hint="They are notified and own the follow-up.">
          <Select id="eq-c" value={v.counsellorId} onChange={(e) => set({ counsellorId: e.target.value })}>
            <option value="">Not assigned yet</option>
            {counsellors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Follow up on" htmlFor="eq-f" required>
          <Input id="eq-f" type="date" value={v.nextFollowUp} onChange={(e) => set({ nextFollowUp: e.target.value })} />
        </Field>
      </div>
      <Field label="Notes" htmlFor="eq-x" hint="Budget, timing, who referred them…">
        <Input id="eq-x" value={v.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={500} />
      </Field>
      <Button
        type="button"
        size="sm"
        className="self-end"
        pending={pending}
        onClick={() =>
          run(
            () =>
              createEnquiry({
                ...v,
                branchId,
                source: v.source as "walk_in",
                counsellorId: v.counsellorId || null,
                nextFollowUp: v.nextFollowUp || null,
                patientId: preset?.patientId ?? null,
                consultationId: preset?.consultationId ?? null,
              }),
            preset ? "Forwarded to the counsellor." : undefined,
            (id) => (preset ? setV(blank) : router.push(`/enquiries/${id}`)),
          )
        }
      >
        {preset ? "Forward to counsellor" : "Save enquiry"}
      </Button>
    </div>
  );
}

// ───────────── Update / activity / link ─────────────

export function EnquiryUpdate({
  id,
  initial,
  counsellors,
}: {
  id: string;
  initial: { status: string; lostReason: string; counsellorId: string; nextFollowUp: string; interest: string; notes: string };
  counsellors: Opt[];
}) {
  const [v, setV] = useState(initial);
  const set = (p: Partial<typeof initial>) => setV((x) => ({ ...x, ...p }));
  const { error, ok, pending, run } = useRun();
  const open = v.status !== "won" && v.status !== "lost";
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Stage" htmlFor="eu-s">
          <Select id="eu-s" value={v.status} onChange={(e) => set({ status: e.target.value })}>
            {ENQUIRY_STATUSES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Counsellor" htmlFor="eu-c">
          <Select id="eu-c" value={v.counsellorId} onChange={(e) => set({ counsellorId: e.target.value })}>
            <option value="">Not assigned</option>
            {counsellors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        {open ? (
          <Field label="Next follow-up" htmlFor="eu-f" required>
            <Input id="eu-f" type="date" value={v.nextFollowUp} onChange={(e) => set({ nextFollowUp: e.target.value })} />
          </Field>
        ) : v.status === "lost" ? (
          <Field label="Why lost" htmlFor="eu-l" required>
            <Select id="eu-l" value={v.lostReason} onChange={(e) => set({ lostReason: e.target.value })}>
              <option value="">Choose…</option>
              {LOST_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
      </div>
      <Field label="Requirement" htmlFor="eu-i">
        <Textarea id="eu-i" rows={2} value={v.interest} onChange={(e) => set({ interest: e.target.value })} maxLength={1000} />
      </Field>
      <Field label="Notes" htmlFor="eu-n">
        <Input id="eu-n" value={v.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={500} />
      </Field>
      <Button
        type="button"
        size="sm"
        className="self-end"
        pending={pending}
        onClick={() => run(() => updateEnquiry(id, { ...v, counsellorId: v.counsellorId || null, nextFollowUp: v.nextFollowUp || null }), "Saved.")}
      >
        Save changes
      </Button>
    </div>
  );
}

export function ActivityForm({ id, open }: { id: string; open: boolean }) {
  const [kind, setKind] = useState("call");
  const [text, setText] = useState("");
  const [next, setNext] = useState("");
  const { error, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-2">
      {error && <FormMessage>{error}</FormMessage>}
      <div className="flex flex-wrap gap-2">
        <Select aria-label="What happened" value={kind} onChange={(e) => setKind(e.target.value)} className="w-32">
          {Object.entries(ACTIVITY_KINDS).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </Select>
        <Input aria-label="What was discussed" placeholder="What was discussed / next step" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} className="min-w-48 flex-1" />
        {open && (
          <label className="flex items-center gap-2 text-xs text-text-muted">
            Next follow-up (optional)
            <Input type="date" value={next} onChange={(e) => setNext(e.target.value)} className="w-40" />
          </label>
        )}
        <Button type="button" size="sm" pending={pending} onClick={() => run(() => logActivity(id, kind, text, next || null), undefined, () => (setText(""), setNext("")))}>
          Log
        </Button>
      </div>
    </div>
  );
}

export function LinkPatient({ id, candidates }: { id: string; candidates: Opt[] }) {
  const [p, setP] = useState(candidates[0]?.id ?? "");
  const { error, pending, run } = useRun();
  if (!candidates.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {error && <FormMessage>{error}</FormMessage>}
      <Select aria-label="Patient" value={p} onChange={(e) => setP(e.target.value)} className="w-64">
        {candidates.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
      <Button type="button" size="sm" variant="secondary" pending={pending} disabled={!p} onClick={() => run(() => linkPatient(id, p))}>
        Link this patient
      </Button>
    </div>
  );
}

// ───────────── Quotation builder ─────────────

export type QuoteCatalog = { kind: "service" | "package" | "product"; id: string; name: string; ratePaise: number; sessions: number | null };
type Line = { key: string; kind: QuoteItem["kind"]; refId: string | null; description: string; sessions: string; qty: string; rate: string; discount: string };

const toLine = (i: QuoteItem, n: number): Line => ({
  key: `l${n}`,
  kind: i.kind,
  refId: i.ref_id,
  description: i.description,
  sessions: i.sessions ? String(i.sessions) : "",
  qty: String(i.qty),
  rate: paiseToRupeesInput(i.rate_paise),
  discount: i.discount_pct ? String(i.discount_pct) : "",
});

export function QuotationBuilder({
  branchId,
  enquiryId,
  patientId,
  catalog,
  quotationId,
  initial,
  editable,
  doneHref,
}: {
  branchId: string;
  enquiryId: string | null;
  patientId: string | null;
  catalog: QuoteCatalog[];
  quotationId: string | null;
  initial?: { title: string; validTill: string; notes: string; items: QuoteItem[] };
  /** true = edit this draft in place; false with a quotationId = save as the next version. */
  editable: boolean;
  doneHref?: (id: string) => string;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [validTill, setValidTill] = useState(initial?.validTill ?? addDays(15));
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [lines, setLines] = useState<Line[]>(() => (initial?.items ?? []).map(toLine));
  const [pick, setPick] = useState("");
  const [n, setN] = useState(1000);
  const { error, pending, run, router } = useRun();

  // Unsaved quotation kept in this tab until it is saved.
  const draft = useDraft(
    `quote:${quotationId ?? `new:${branchId}:${enquiryId ?? ""}:${patientId ?? ""}`}:${editable ? "edit" : "version"}`,
    { title, validTill, notes, lines },
    (d) => {
      setTitle(d.title);
      setValidTill(d.validTill);
      setNotes(d.notes);
      setLines(d.lines);
      setN(Math.max(1000, ...d.lines.map((l) => Number(l.key.slice(1)) || 0)) + 1);
    },
  );

  const upd = (key: string, p: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...p } : l)));
  const add = (l: Omit<Line, "key">) => (setLines((ls) => [...ls, { ...l, key: `n${n}` }]), setN(n + 1));

  const totals = useMemo(() => {
    let gross = 0;
    let disc = 0;
    for (const l of lines) {
      const g = Math.round((Number(l.qty) || 0) * (rupeesToPaise(l.rate) ?? 0));
      gross += g;
      disc += Math.round((g * (Number(l.discount) || 0)) / 100);
    }
    return { gross, disc, total: gross - disc };
  }, [lines]);

  const items = (): QuoteItem[] =>
    lines.map((l) => ({
      kind: l.kind,
      ref_id: l.refId,
      description: l.description.trim(),
      sessions: l.kind === "package" && l.sessions ? Number(l.sessions) : null,
      qty: Number(l.qty) || 0,
      rate_paise: rupeesToPaise(l.rate) ?? -1,
      discount_pct: Number(l.discount) || 0,
    }));

  return (
    <div className="flex flex-col gap-4">
      <DraftNotice draft={draft} />
      {error && <FormMessage>{error}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
        <Field label="Title" htmlFor="qb-t" required hint="e.g. Laser hair reduction, full legs, 6 sessions">
          <Input id="qb-t" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} />
        </Field>
        <Field label="Valid till" htmlFor="qb-v" required>
          <Input id="qb-v" type="date" value={validTill} onChange={(e) => setValidTill(e.target.value)} />
        </Field>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-text-muted">
            <tr>
              <th className="py-2 pr-2">Item</th>
              <th className="w-24 py-2 pr-2" title="Sessions included in a package">In package</th>
              <th className="w-20 py-2 pr-2" title="Number of sessions or units">Qty</th>
              <th className="w-28 py-2 pr-2">Rate ₹</th>
              <th className="w-20 py-2 pr-2">Disc %</th>
              <th className="w-28 py-2 pr-2 text-right">Amount</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {lines.map((l) => {
              const g = Math.round((Number(l.qty) || 0) * (rupeesToPaise(l.rate) ?? 0));
              return (
                <tr key={l.key}>
                  <td className="py-1.5 pr-2">
                    <Input aria-label="Description" value={l.description} onChange={(e) => upd(l.key, { description: e.target.value })} maxLength={200} />
                  </td>
                  <td className="py-1.5 pr-2">
                    {l.kind === "package" ? (
                      <Input aria-label="Sessions in package" inputMode="numeric" value={l.sessions} onChange={(e) => upd(l.key, { sessions: e.target.value.replace(/\D/g, "") })} />
                    ) : (
                      <span className="px-2 text-text-muted">—</span>
                    )}
                  </td>
                  <td className="py-1.5 pr-2">
                    <Input aria-label="Quantity" inputMode="decimal" value={l.qty} onChange={(e) => upd(l.key, { qty: e.target.value })} />
                  </td>
                  <td className="py-1.5 pr-2">
                    <Input aria-label="Rate" inputMode="decimal" value={l.rate} onChange={(e) => upd(l.key, { rate: e.target.value })} />
                  </td>
                  <td className="py-1.5 pr-2">
                    <Input aria-label="Discount %" inputMode="decimal" value={l.discount} onChange={(e) => upd(l.key, { discount: e.target.value })} />
                  </td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{formatINR(g - Math.round((g * (Number(l.discount) || 0)) / 100))}</td>
                  <td>
                    <button type="button" aria-label="Remove line" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} className="p-1 text-text-muted hover:text-destructive">
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </td>
                </tr>
              );
            })}
            {!lines.length && (
              <tr>
                <td colSpan={7} className="py-3 text-text-muted">
                  Add services or packages from the list below.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="Add from catalogue" value={pick} onChange={(e) => setPick(e.target.value)} className="w-72">
          <option value="">Add a service / package…</option>
          {(["package", "service", "product"] as const).map((k) => (
            <optgroup key={k} label={k === "package" ? "Packages" : k === "service" ? "Services" : "Products"}>
              {catalog
                .filter((c) => c.kind === k)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · {formatINR(c.ratePaise)}
                  </option>
                ))}
            </optgroup>
          ))}
        </Select>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={!pick}
          onClick={() => {
            const c = catalog.find((x) => x.id === pick);
            if (c) add({ kind: c.kind, refId: c.id, description: c.name, sessions: c.sessions ? String(c.sessions) : "", qty: "1", rate: paiseToRupeesInput(c.ratePaise), discount: "" });
            setPick("");
          }}
        >
          <Plus className="size-4" aria-hidden /> Add
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => add({ kind: "other", refId: null, description: "", sessions: "", qty: "1", rate: "", discount: "" })}>
          Custom line
        </Button>
      </div>

      <dl className="ml-auto grid w-64 grid-cols-2 gap-1 text-sm tabular-nums">
        <dt className="text-text-muted">Gross</dt>
        <dd className="text-right">{formatINR(totals.gross)}</dd>
        <dt className="text-text-muted">Discount</dt>
        <dd className="text-right">− {formatINR(totals.disc)}</dd>
        <dt className="font-semibold">Quoted total</dt>
        <dd className="text-right font-semibold">{formatINR(totals.total)}</dd>
      </dl>
      <p className="-mt-2 text-right text-xs text-text-muted">For a single service, put the number of sessions in Qty. Prices include GST; the invoice shows the tax breakup. Discount limits are checked when billing.</p>

      <Field label="Notes for the patient" htmlFor="qb-n" hint="Payment plan, what is included, what to expect.">
        <Textarea id="qb-n" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />
      </Field>
      <Button
        type="button"
        size="sm"
        className="self-end"
        pending={pending}
        onClick={() =>
          run(
            () => sendWithDraft(draft, () => saveQuotation(quotationId, !!quotationId && !editable, { branchId, enquiryId, patientId, title, validTill, notes, items: items() })),
            undefined,
            (id) => id && router.push(doneHref ? doneHref(id) : `/enquiries/quotations/${id}`),
          )
        }
      >
        {quotationId && !editable ? "Save as new version" : quotationId ? "Save draft" : "Create quotation"}
      </Button>
    </div>
  );
}

export function QuoteStatusActions({ id, status }: { id: string; status: string }) {
  const { error, pending, run } = useRun();
  if (status === "superseded" || status === "converted") return null;
  const btn = (s: "sent" | "accepted" | "rejected", label: string, variant: "primary" | "secondary" | "destructive" = "secondary") => (
    <Button key={s} type="button" size="sm" variant={variant} pending={pending} disabled={status === s} onClick={() => run(() => setQuotationStatus(id, s))}>
      {label}
    </Button>
  );
  return (
    <div className="flex flex-wrap items-center gap-2">
      {error && <FormMessage>{error}</FormMessage>}
      {status === "draft" && btn("sent", "Mark shared with patient")}
      {status !== "accepted" && btn("accepted", "Patient accepted", "primary")}
      {status !== "rejected" && btn("rejected", "Patient declined", "destructive")}
    </div>
  );
}
