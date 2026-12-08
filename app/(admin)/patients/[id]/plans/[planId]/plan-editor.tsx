"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { DraftNotice, sendWithDraft, useDraft } from "@/components/drafts";
import { MarkupCanvas, type Mark } from "@/components/clinical/markup-canvas";
import { PhotoUpload } from "@/components/clinical/photo-upload";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { formatINR, paiseToRupeesInput, rupeesToPaise } from "@/lib/money";
import { cn } from "@/lib/utils";
import { savePlan } from "../../../../plans/actions";

export type CatalogOption = { kind: "service" | "package"; id: string; name: string; pricePaise: number | null };
export type PhotoOption = { id: string; path: string; url: string | null; label: string };
type BodyPart = { id: string; name: string; parentId: string | null };
type Item = { key: string; kind: "service" | "package" | "product" | "other"; refId: string | null; description: string; params: { label: string; value: string }[]; bodyPartIds: string[]; sessions: number; price: string; notes: string };

/** Parameter fields suggested by procedure name (doctors can add/remove). */
function presetParams(name: string): { label: string; value: string }[] {
  const n = name.toLowerCase();
  const p = (...labels: string[]) => labels.map((label) => ({ label, value: "" }));
  if (n.includes("peel")) return p("Type of peel", "Concentration");
  if (n.includes("filler")) return p("Product", "Volume (ml)");
  if (n.includes("botox") || n.includes("toxin")) return p("Product", "Units");
  if (n.includes("laser")) return p("Device", "Fluence", "Spot size");
  if (n.includes("prp") || n.includes("gfc") || n.includes("exosome")) return p("Volume (ml)", "Preparation");
  if (n.includes("transplant") || n.includes("fue") || n.includes("graft")) return p("Grafts", "Technique");
  if (n.includes("needling") || n.includes("derma")) return p("Needle depth (mm)", "Serum");
  if (n.includes("hydrafacial") || n.includes("facial")) return p("Serum / booster");
  return [];
}

let seq = 0;
const key = () => `i${Date.now().toString(36)}${++seq}`;

export function PlanEditor({
  planId,
  patient,
  branchId,
  businessId,
  consultationId,
  catalog,
  bodyParts,
  photos,
  canWrite,
  initial,
}: {
  planId: string | null;
  patient: { id: string; name: string; code: string };
  branchId: string;
  businessId: string;
  consultationId: string | null;
  catalog: CatalogOption[];
  bodyParts: BodyPart[];
  photos: PhotoOption[];
  canWrite: boolean;
  initial: {
    title: string;
    status: "draft" | "proposed" | "accepted" | "declined" | "completed";
    photoId: string | null;
    baseDiagram: "face_front" | "scalp_top";
    markup: Mark[];
    notes: string;
    items: { id: string; kind: Item["kind"]; refId: string | null; description: string; params: { label: string; value: string }[]; bodyPartIds: string[]; sessions: number; pricePaise: number; notes: string | null }[];
  };
}) {
  const router = useRouter();
  const [title, setTitle] = useState(initial.title);
  const [status, setStatus] = useState(initial.status);
  const [photoId, setPhotoId] = useState(initial.photoId);
  const [diagram, setDiagram] = useState(initial.baseDiagram);
  const [marks, setMarks] = useState<Mark[]>(initial.markup);
  const [notes, setNotes] = useState(initial.notes);
  const [items, setItems] = useState<Item[]>(() =>
    initial.items.map((i) => ({ key: i.id, kind: i.kind, refId: i.refId, description: i.description, params: i.params, bodyPartIds: i.bodyPartIds, sessions: i.sessions, price: paiseToRupeesInput(i.pricePaise), notes: i.notes ?? "" })),
  );
  const [active, setActive] = useState<string | null>(items[0]?.key ?? null);
  const [pick, setPick] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ro = !canWrite;

  // Unsaved plan kept in this tab until it is saved.
  const draft = useDraft(
    canWrite ? `plan:${planId ?? `new:${patient.id}:${consultationId ?? ""}`}` : null,
    { title, status, photoId, diagram, marks, notes, items },
    (d) => {
      setTitle(d.title);
      setStatus(d.status);
      setPhotoId(d.photoId && photos.some((p) => p.id === d.photoId) ? d.photoId : null);
      setDiagram(d.diagram);
      setMarks(d.marks);
      setNotes(d.notes);
      setItems(d.items);
      setActive(d.items[0]?.key ?? null);
    },
  );

  const current = items.find((i) => i.key === active) ?? null;
  const update = (patch: Partial<Item>) => setItems((xs) => xs.map((x) => (x.key === active ? { ...x, ...patch } : x)));
  const photo = photos.find((p) => p.id === photoId) ?? null;
  const groups = useMemo(() => bodyParts.filter((b) => !b.parentId).map((p) => ({ parent: p, children: bodyParts.filter((b) => b.parentId === p.id) })), [bodyParts]);
  const partName = useMemo(() => new Map(bodyParts.map((b) => [b.id, b.name])), [bodyParts]);
  const total = items.reduce((s, i) => s + (rupeesToPaise(i.price) || 0), 0);

  function addFromCatalog(value: string) {
    const c = catalog.find((x) => `${x.kind}:${x.id}` === value);
    const k = key();
    const item: Item = c
      ? { key: k, kind: c.kind, refId: c.id, description: c.name, params: presetParams(c.name), bodyPartIds: [], sessions: 1, price: c.pricePaise != null ? paiseToRupeesInput(c.pricePaise) : "", notes: "" }
      : { key: k, kind: "other", refId: null, description: "", params: [], bodyPartIds: [], sessions: 1, price: "", notes: "" };
    setItems((xs) => [...xs, item]);
    setActive(k);
    setPick("");
  }

  function save() {
    setError(null);
    setNotice(null);
    const bad = items.find((i) => Number.isNaN(rupeesToPaise(i.price)));
    if (bad) return setError(`"${bad.description || "Procedure"}": enter a valid price.`);
    start(async () => {
      const res = await sendWithDraft(draft, () => savePlan({
        planId,
        patientId: patient.id,
        branchId,
        consultationId,
        title: title.trim() || "Treatment plan",
        status,
        photoId,
        baseDiagram: diagram,
        markup: marks,
        notes,
        items: items.map((i) => ({
          key: i.key,
          kind: i.kind,
          refId: i.refId,
          description: i.description,
          params: i.params.filter((p) => p.label.trim()),
          bodyPartIds: i.bodyPartIds,
          sessions: i.sessions,
          pricePaise: rupeesToPaise(i.price) || 0,
          notes: i.notes,
        })),
      }));
      if (res.error) return setError(res.error);
      setNotice("Plan saved.");
      if (!planId && res.id) router.replace(`/patients/${patient.id}/plans/${res.id}`);
      else router.refresh();
    });
  }

  return (
    <>
    <DraftNotice draft={draft} className="mb-4" />
    <div className="grid gap-5 xl:grid-cols-[250px_minmax(0,1fr)_340px]">
      {/* Left: patient + procedures */}
      <Card className="flex flex-col gap-4 p-4 xl:self-start">
        <div>
          <p className="font-semibold text-text">{patient.name}</p>
          <p className="font-mono text-xs text-text-muted">{patient.code}</p>
        </div>
        <Field label="Plan title" htmlFor="pl-title">
          <Input id="pl-title" value={title} onChange={(e) => setTitle(e.target.value)} disabled={ro} />
        </Field>
        <Field label="Status" htmlFor="pl-status">
          <Select id="pl-status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} disabled={ro}>
            <option value="draft">Draft</option>
            <option value="proposed">Proposed to patient</option>
            <option value="accepted">Accepted</option>
            <option value="declined">Declined</option>
            <option value="completed">Completed</option>
          </Select>
        </Field>
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-muted">Recommended procedures</p>
          <ul className="flex flex-col gap-1">
            {items.map((i, n) => (
              <li key={i.key}>
                <button
                  type="button"
                  onClick={() => setActive(i.key)}
                  className={cn("flex w-full items-center gap-2 rounded-[var(--radius-control)] px-2 py-1.5 text-left text-sm", active === i.key ? "bg-primary-tint font-semibold text-peacock-deep" : "hover:bg-shell")}
                >
                  <span className="grid size-5 shrink-0 place-items-center rounded-full bg-peacock text-[11px] font-bold text-white">{n + 1}</span>
                  <span className="truncate">{i.description || "New procedure"}</span>
                </button>
              </li>
            ))}
          </ul>
          {!ro && (
            <Select aria-label="Add procedure" className="mt-2 h-9" value={pick} onChange={(e) => e.target.value && addFromCatalog(e.target.value)}>
              <option value="">+ Add procedure…</option>
              <optgroup label="Services">
                {catalog.filter((c) => c.kind === "service").map((c) => (
                  <option key={c.id} value={`service:${c.id}`}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Packages">
                {catalog.filter((c) => c.kind === "package").map((c) => (
                  <option key={c.id} value={`package:${c.id}`}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
              <option value="other:custom">Custom procedure…</option>
            </Select>
          )}
        </div>
      </Card>

      {/* Centre: photo / diagram with markup */}
      <div className="flex flex-col gap-3">
        <Card className="p-3">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => (setPhotoId(null), setDiagram("face_front"))} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", !photoId && diagram === "face_front" ? "border-primary bg-primary-tint text-peacock-deep" : "border-border")} disabled={ro}>
              Face diagram
            </button>
            <button type="button" onClick={() => (setPhotoId(null), setDiagram("scalp_top"))} className={cn("rounded-full border px-3 py-1 text-xs font-semibold", !photoId && diagram === "scalp_top" ? "border-primary bg-primary-tint text-peacock-deep" : "border-border")} disabled={ro}>
              Scalp diagram
            </button>
            {photos.map((p) => (
              <button key={p.id} type="button" onClick={() => setPhotoId(p.id)} title={p.label} disabled={ro} className={cn("size-10 overflow-hidden rounded-[var(--radius-control)] border-2", photoId === p.id ? "border-primary" : "border-transparent")}>
                {p.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.url} alt={p.label} className="size-full object-cover" />
                ) : (
                  <span className="text-[10px]">?</span>
                )}
              </button>
            ))}
            {!ro && <PhotoUpload businessId={businessId} patientId={patient.id} branchId={branchId} onUploaded={(ph) => setPhotoId(ph.id)} />}
          </div>
          <div className="mx-auto max-w-md">
            <MarkupCanvas
              imageUrl={photo?.url ?? null}
              diagram={diagram}
              marks={marks}
              onChange={ro ? undefined : setMarks}
              readOnly={ro}
              activeItemId={active}
              pinLabelFor={(m) => {
                const n = items.findIndex((i) => i.key === m.itemId);
                return n >= 0 ? String(n + 1) : "•";
              }}
            />
          </div>
          {!ro && <p className="mt-2 text-center text-xs text-text-muted">Pins dropped while a procedure is selected are numbered to match it.</p>}
        </Card>
        <Card className="p-4">
          <Field label="Notes for the patient / counsellor" htmlFor="pl-notes">
            <Textarea id="pl-notes" value={notes} onChange={(e) => setNotes(e.target.value)} disabled={ro} />
          </Field>
        </Card>
      </div>

      {/* Right: selected procedure + cost summary */}
      <div className="flex flex-col gap-4 xl:self-start">
        {current ? (
          <Card>
            <CardHeader
              title={
                <span className="flex items-center gap-2">
                  <Sparkles className="size-4 text-gold" aria-hidden />
                  {current.description || "New procedure"}
                </span>
              }
              actions={
                !ro && (
                  <button type="button" aria-label="Remove procedure" onClick={() => (setItems((xs) => xs.filter((x) => x.key !== current.key)), setMarks((ms) => ms.filter((m) => m.itemId !== current.key)), setActive(null))} className="text-text-muted hover:text-destructive">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                )
              }
            />
            <div className="flex flex-col gap-3 p-4">
              <Field label="Procedure" htmlFor="it-desc">
                <Input id="it-desc" value={current.description} onChange={(e) => update({ description: e.target.value })} disabled={ro} />
              </Field>
              {current.params.map((p, n) => (
                <div key={n} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                  <Field label="Parameter" htmlFor={`pl-${n}`}>
                    <Input id={`pl-${n}`} value={p.label} onChange={(e) => update({ params: current.params.map((x, j) => (j === n ? { ...x, label: e.target.value } : x)) })} disabled={ro} />
                  </Field>
                  <Field label="Value" htmlFor={`pv-${n}`}>
                    <Input id={`pv-${n}`} value={p.value} onChange={(e) => update({ params: current.params.map((x, j) => (j === n ? { ...x, value: e.target.value } : x)) })} disabled={ro} />
                  </Field>
                  {!ro && (
                    <button type="button" aria-label="Remove parameter" onClick={() => update({ params: current.params.filter((_, j) => j !== n) })} className="mb-2 text-text-muted hover:text-destructive">
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  )}
                </div>
              ))}
              {!ro && (
                <button type="button" onClick={() => update({ params: [...current.params, { label: "", value: "" }] })} className={buttonClass("secondary", "xs", "self-start")}>
                  <Plus className="size-3.5" aria-hidden /> Add parameter
                </button>
              )}
              <div>
                <p className="mb-1 text-[13px] font-semibold text-text">Body area</p>
                {current.bodyPartIds.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    {current.bodyPartIds.map((b) => (
                      <span key={b} className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs">
                        {partName.get(b)}
                        {!ro && (
                          <button type="button" aria-label="Remove" onClick={() => update({ bodyPartIds: current.bodyPartIds.filter((x) => x !== b) })}>
                            ×
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}
                {!ro && (
                  <Select aria-label="Add body area" className="h-9" value="" onChange={(e) => e.target.value && !current.bodyPartIds.includes(e.target.value) && update({ bodyPartIds: [...current.bodyPartIds, e.target.value] })}>
                    <option value="">+ Add area…</option>
                    {groups.map(({ parent, children }) => (
                      <optgroup key={parent.id} label={parent.name}>
                        <option value={parent.id}>{parent.name} (whole)</option>
                        {children.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </Select>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Sessions" htmlFor="it-ses">
                  <Input id="it-ses" type="number" min={1} max={100} value={current.sessions} onChange={(e) => update({ sessions: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })} disabled={ro} />
                </Field>
                <Field label="Price (₹)" htmlFor="it-price">
                  <Input id="it-price" inputMode="decimal" value={current.price} onChange={(e) => update({ price: e.target.value })} disabled={ro} className="tabular-nums" />
                </Field>
              </div>
            </div>
          </Card>
        ) : (
          <Card className="p-5 text-sm text-text-muted">Add a procedure on the left, then mark the areas on the photo.</Card>
        )}

        <Card>
          <CardHeader title="Cost summary" />
          <ul className="divide-y divide-border text-sm">
            {items.map((i, n) => (
              <li key={i.key} className="flex justify-between gap-3 px-4 py-2">
                <span className="min-w-0">
                  <span className="font-semibold">{n + 1}. </span>
                  {i.description || "Procedure"}
                  <span className="block truncate text-xs text-text-muted">
                    {[i.sessions > 1 ? `${i.sessions} sessions` : null, ...i.params.filter((p) => p.value).map((p) => `${p.label}: ${p.value}`)].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums">{formatINR(rupeesToPaise(i.price) || 0)}</span>
              </li>
            ))}
          </ul>
          <div className="flex justify-between border-t border-border px-4 py-3 font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{formatINR(total)}</span>
          </div>
        </Card>

        {(error || notice) && <FormMessage tone={error ? "error" : "success"}>{error ?? notice}</FormMessage>}
        {canWrite && (
          <Button type="button" onClick={save} pending={pending}>
            {pending ? "Saving…" : "Save plan"}
          </Button>
        )}
        {planId && items.length > 0 && (
          <a href={`/billing/new?patient=${patient.id}&plan=${planId}`} className={buttonClass("secondary", "md")}>
            Create invoice from plan
          </a>
        )}
      </div>
    </div>
    </>
  );
}
