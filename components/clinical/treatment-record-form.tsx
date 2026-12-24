"use client";

import { useMemo, useState, useTransition } from "react";
import { useSubmitKey } from "@/components/use-submit-key";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { DraftNotice, sendWithDraft, useDraft } from "@/components/drafts";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { TREATMENT_SAFETY_STEPS } from "@/config/sop";
import { cn } from "@/lib/utils";
import { recordTreatment } from "@/app/(admin)/treatments/actions";
import { sendSessionSignoffOtp } from "@/app/(admin)/packages/actions";

export type TxService = { id: string; name: string; equipmentKind: string | null; aftercare: string | null; protocol: string | null; recipe: { productId: string; qty: number }[] };
export type TxEquipment = { id: string; name: string; kind: string | null; status: string };
export type TxProduct = { id: string; name: string; unit: string; onHand: number };
export type TxBodyPart = { id: string; name: string; parentId: string | null };

/** SOP 4.4 treatment record: every mandatory particular, preparation & infection control, consumables, aftercare and follow-up. */
export function TreatmentRecordForm({
  context,
  services,
  equipment,
  products,
  bodyParts,
  initialParams,
  signoffEnabled,
  performer,
  doneHref,
  defaultProcedure,
}: {
  context: { branchId: string; patientId: string; appointmentId: string | null; sessionId: string | null; taskId: string | null };
  services: TxService[];
  equipment: TxEquipment[];
  products: TxProduct[];
  bodyParts: TxBodyPart[];
  initialParams: { label: string; value: string }[];
  signoffEnabled: boolean;
  performer: { name: string; role: string; at: string };
  doneHref: string;
  /** Task title: what was asked for. Prefills the procedure and picks the matching service, if any. */
  defaultProcedure?: string;
}) {
  const router = useRouter();
  const first = defaultProcedure ? services.find((s) => defaultProcedure.toLowerCase().includes(s.name.toLowerCase())) : services[0];
  const [serviceId, setServiceId] = useState<string>(first?.id ?? "");
  const svc = services.find((s) => s.id === serviceId) ?? null;
  const [procedureName, setProcedureName] = useState(defaultProcedure ?? first?.name ?? "");
  const [equipmentId, setEquipmentId] = useState("");
  const [params, setParams] = useState(initialParams.length ? initialParams : [{ label: "", value: "" }]);
  const fromRecipe = (s: TxService | undefined) => (s?.recipe ?? []).map((r) => ({ productId: r.productId, qty: String(r.qty) }));
  const [lines, setLines] = useState<{ productId: string; qty: string }[]>(fromRecipe(first));
  const [saveRecipe, setSaveRecipe] = useState(false);
  const [noProducts, setNoProducts] = useState(false);
  const [parts, setParts] = useState<Set<string>>(new Set());
  const [safety, setSafety] = useState<Record<string, boolean>>({});
  const [pack, setPack] = useState("");
  const [observations, setObservations] = useState("");
  const [aftercare, setAftercare] = useState(first?.aftercare ?? "");
  const [followUp, setFollowUp] = useState("");
  const [noFollowUp, setNoFollowUp] = useState("");
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const submitKey = useSubmitKey();

  // The record being written is kept in this tab until it is saved (not the one-time code).
  const draft = useDraft(
    `treatment:${context.branchId}:${context.patientId}:${context.appointmentId ?? ""}:${context.sessionId ?? ""}:${context.taskId ?? ""}`,
    { serviceId, procedureName, equipmentId, params, lines, saveRecipe, noProducts, parts: [...parts].sort(), safety, pack, observations, aftercare, followUp, noFollowUp },
    (d) => {
      setServiceId(services.some((x) => x.id === d.serviceId) ? d.serviceId : (first?.id ?? ""));
      setProcedureName(d.procedureName);
      setEquipmentId(equipment.some((x) => x.id === d.equipmentId) ? d.equipmentId : "");
      setParams(d.params);
      setLines(d.lines.filter((l) => !l.productId || products.some((x) => x.id === l.productId)));
      setSaveRecipe(d.saveRecipe);
      setNoProducts(d.noProducts);
      setParts(new Set(d.parts));
      setSafety(d.safety);
      setPack(d.pack);
      setObservations(d.observations);
      setAftercare(d.aftercare);
      setFollowUp(d.followUp);
      setNoFollowUp(d.noFollowUp);
    },
  );

  const machines = equipment.filter((e) => !svc?.equipmentKind || e.kind === svc.equipmentKind);
  const groups = useMemo(() => bodyParts.filter((b) => !b.parentId).map((p) => ({ parent: p, children: bodyParts.filter((b) => b.parentId === p.id) })), [bodyParts]);

  const pickService = (id: string) => {
    setServiceId(id);
    const s = services.find((x) => x.id === id);
    if (s) {
      setProcedureName(s.name);
      if (!aftercare.trim() || services.some((x) => x.aftercare === aftercare)) setAftercare(s.aftercare ?? "");
      if (s.recipe.length) setLines(fromRecipe(s));
    }
  };

  const submit = () =>
    start(async () => {
      setError(null);
      const res = await sendWithDraft(draft, () => recordTreatment({
        ...context,
        serviceId: serviceId || null,
        procedureName,
        equipmentId: equipmentId || null,
        parameters: params.filter((p) => p.label.trim() && p.value.trim()),
        products: noProducts ? [] : lines.filter((l) => l.productId && Number(l.qty) > 0).map((l) => ({ productId: l.productId, qty: Number(l.qty), batchId: null })),
        noProducts,
        bodyPartIds: [...parts],
        safety,
        instrumentPack: pack,
        observations,
        aftercare,
        followUpDate: followUp || null,
        noFollowUpReason: followUp ? "" : noFollowUp,
        otp: otp.trim() || null,
        saveRecipe,
        submitKey: submitKey.get(),
      }));
      if (res.error) {
        setError(res.error);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      router.push(doneHref);
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-5">
      <DraftNotice draft={draft} />
      {error && <FormMessage>{error}</FormMessage>}

      <Card className="p-5">
        <div className="grid gap-4 md:grid-cols-3">
          {services.length > 0 && (
            <Field label="Service" htmlFor="tr-svc">
              <Select id="tr-svc" value={serviceId} onChange={(e) => pickService(e.target.value)}>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
                <option value="">Other procedure</option>
              </Select>
            </Field>
          )}
          <Field label="Procedure performed" htmlFor="tr-name" required>
            <Input id="tr-name" value={procedureName} onChange={(e) => setProcedureName(e.target.value)} maxLength={160} />
          </Field>
          <Field label="Performed by" htmlFor="tr-by" hint={performer.at}>
            <Input id="tr-by" value={`${performer.name} · ${performer.role}`} readOnly />
          </Field>
        </div>
        {svc?.protocol && (
          <details className="mt-4 rounded-[var(--radius-control)] bg-shell p-3 text-sm">
            <summary className="cursor-pointer font-semibold text-text">Approved protocol for {svc.name}</summary>
            <p className="mt-2 whitespace-pre-wrap text-text-muted">{svc.protocol}</p>
          </details>
        )}
      </Card>

      <Card>
        <CardHeader title="Preparation & infection control" eyebrow="SOP 4.2 / 4.3 preparation and SOP 5.2 — confirm every step" />
        <div className="grid gap-2 p-5 sm:grid-cols-2">
          {TREATMENT_SAFETY_STEPS.map((s) => (
            <label key={s.key} className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={safety[s.key] === true} onChange={(e) => setSafety((x) => ({ ...x, [s.key]: e.target.checked }))} />
              <span>{s.label}</span>
            </label>
          ))}
          <Field label="Sterilised instrument pack / cycle no." htmlFor="tr-pack" hint="When sterile instruments were used." className="sm:col-span-2">
            <Input id="tr-pack" value={pack} onChange={(e) => setPack(e.target.value)} maxLength={60} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title="Equipment & parameters" />
        <div className="flex flex-col gap-4 p-5">
          <Field label="Machine / equipment" htmlFor="tr-eq" required={!!svc?.equipmentKind} hint={svc?.equipmentKind ? `This service needs a ${svc.equipmentKind} machine.` : "Where applicable."}>
            <Select id="tr-eq" value={equipmentId} onChange={(e) => setEquipmentId(e.target.value)}>
              <option value="">{svc?.equipmentKind ? "Choose the machine…" : "No machine used"}</option>
              {machines.map((m) => (
                <option key={m.id} value={m.id} disabled={m.status !== "in_service"}>
                  {m.name}
                  {m.status !== "in_service" ? " (out of service)" : ""}
                </option>
              ))}
            </Select>
          </Field>
          <div>
            <p className="mb-1.5 text-[13px] font-semibold text-text">Parameters (as per protocol)</p>
            <div className="flex flex-col gap-2">
              {params.map((p, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                  <Input aria-label="Setting" placeholder="Setting, e.g. Fluence" value={p.label} onChange={(e) => setParams((x) => x.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)))} />
                  <Input aria-label="Value" placeholder="Value, e.g. 18 J/cm²" value={p.value} onChange={(e) => setParams((x) => x.map((y, j) => (j === i ? { ...y, value: e.target.value } : y)))} />
                  <button type="button" onClick={() => setParams((x) => x.filter((_, j) => j !== i))} className="px-2 text-text-muted hover:text-destructive" aria-label="Remove setting">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              ))}
            </div>
            <button type="button" onClick={() => setParams((x) => [...x, { label: "", value: "" }])} className={buttonClass("secondary", "sm", "mt-2")}>
              <Plus className="size-4" aria-hidden /> Add setting
            </button>
          </div>
          {bodyParts.length > 0 && (
            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-text">Body areas treated</p>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {groups.map(({ parent, children }) => (
                  <div key={parent.id} className="flex flex-wrap gap-1.5">
                    {[parent, ...children].map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        aria-pressed={parts.has(b.id)}
                        onClick={() => setParts((s) => { const n = new Set(s); if (n.has(b.id)) n.delete(b.id); else n.add(b.id); return n; })}
                        className={cn("rounded-full border px-2.5 py-0.5 text-xs", b.id === parent.id && "font-semibold", parts.has(b.id) ? "border-primary bg-primary-tint text-peacock-deep" : "border-border bg-surface text-text-muted")}
                      >
                        {b.name}
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Products & consumables used" eyebrow="Taken out of this branch's stock, earliest expiry first" />
        <div className="flex flex-col gap-2 p-5">
          {!noProducts &&
            lines.map((l, i) => {
              const prod = products.find((p) => p.id === l.productId);
              return (
                <div key={i} className="grid grid-cols-[2fr_1fr_auto] items-center gap-2">
                  <Select aria-label="Product" value={l.productId} onChange={(e) => setLines((x) => x.map((y, j) => (j === i ? { ...y, productId: e.target.value } : y)))}>
                    <option value="">Choose a product…</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id} disabled={p.onHand <= 0}>
                        {p.name} ({p.onHand > 0 ? `${p.onHand} ${p.unit} in stock` : "out of stock"})
                      </option>
                    ))}
                  </Select>
                  <Input aria-label="Quantity" type="number" min={0} step="0.001" placeholder={prod?.unit ?? "Qty"} value={l.qty} onChange={(e) => setLines((x) => x.map((y, j) => (j === i ? { ...y, qty: e.target.value } : y)))} />
                  <button type="button" onClick={() => setLines((x) => x.filter((_, j) => j !== i))} className="px-2 text-text-muted hover:text-destructive" aria-label="Remove product">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              );
            })}
          {!noProducts && (
            <button type="button" onClick={() => setLines((x) => [...x, { productId: "", qty: "1" }])} className={buttonClass("secondary", "sm", "self-start")}>
              <Plus className="size-4" aria-hidden /> Add product
            </button>
          )}
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={noProducts} onChange={(e) => setNoProducts(e.target.checked)} /> No products or consumables used
          </label>
          {serviceId && !noProducts && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={saveRecipe} onChange={(e) => setSaveRecipe(e.target.checked)} /> Save these as the standard consumables for {svc?.name ?? "this service"}
            </label>
          )}
        </div>
      </Card>

      <Card className="p-5">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Observations & patient response" htmlFor="tr-obs" required hint="How the patient tolerated it, reactions, end-point reached.">
            <Textarea id="tr-obs" rows={4} value={observations} onChange={(e) => setObservations(e.target.value)} maxLength={2000} />
          </Field>
          <Field label="Aftercare instructions given" htmlFor="tr-after" required hint="Doctor-approved instructions explained to the patient.">
            <Textarea id="tr-after" rows={4} value={aftercare} onChange={(e) => setAftercare(e.target.value)} maxLength={2000} />
          </Field>
          <Field label="Next appointment / follow-up date" htmlFor="tr-fu" required hint="Reception gets a task to book it.">
            <Input id="tr-fu" type="date" value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
          </Field>
          {!followUp && (
            <Field label="Or: why no follow-up is needed" htmlFor="tr-nofu">
              <Input id="tr-nofu" value={noFollowUp} onChange={(e) => setNoFollowUp(e.target.value)} maxLength={200} placeholder="e.g. next session already booked in the package" />
            </Field>
          )}
        </div>
        {context.sessionId && signoffEnabled && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            {otpSentTo ? (
              <>
                <span className="text-text-muted">Sign-off code sent to {otpSentTo}</span>
                <Input aria-label="Verification code" className="h-9 w-28 tabular-nums" inputMode="numeric" placeholder="Code" value={otp} onChange={(e) => setOtp(e.target.value)} maxLength={6} />
              </>
            ) : (
              <button
                type="button"
                disabled={pending}
                className={buttonClass("secondary", "sm")}
                onClick={() =>
                  start(async () => {
                    const res = await sendSessionSignoffOtp(context.sessionId!);
                    if (res.error) setError(res.error);
                    else setOtpSentTo(res.masked ?? "the patient");
                  })
                }
              >
                Patient sign-off: send OTP
              </button>
            )}
            <span className="text-xs text-text-faint">Optional</span>
          </div>
        )}
      </Card>

      <div className="flex justify-end">
        <Button type="button" pending={pending} onClick={submit}>
          {pending ? "Saving…" : "Save treatment record"}
        </Button>
      </div>
    </div>
  );
}
