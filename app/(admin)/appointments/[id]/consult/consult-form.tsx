"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Printer, Trash2, X } from "lucide-react";
import { DraftNotice, sendWithDraft, useDraft } from "@/components/drafts";
import { Button, buttonClass } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { DOSES, EMPTY_RX, FREQUENCIES, ROUTES, type FieldSpec, type RxItem } from "@/lib/clinical";
import { MedicinePicker, type MedicineOption } from "@/components/clinical/medicine-picker";
import { cn } from "@/lib/utils";
import { saveConsultation, saveRxTemplate } from "../../../clinical/actions";
import { CONSULT_OUTCOMES, consultOutcomeOf, consultStepsFor, type ConsultOutcome } from "@/config/sop";

type Template = { id: string; name: string; specialty: string; schema: FieldSpec[] };
type RxTemplate = { id: string; name: string; items: RxItem[]; mine: boolean };

export function ConsultForm({
  appointmentId,
  canWrite,
  canShareTemplates,
  templates,
  rxTemplates,
  medicines = [],
  initial,
}: {
  appointmentId: string;
  canWrite: boolean;
  canShareTemplates: boolean;
  templates: Template[];
  rxTemplates: RxTemplate[];
  /** The clinic's medicines (pharmacy Rx and OTC products) offered while typing a medicine. */
  medicines?: MedicineOption[];
  initial: {
    templateId: string | null;
    chiefComplaint: string;
    data: Record<string, unknown>;
    diagnosis: string[];
    advice: string;
    followUpDate: string | null;
    rx: RxItem[];
    rxNotes: string;
    rxPatientVisible: boolean;
    prescriptionId: string | null;
    sop: Record<string, boolean | string>;
  };
}) {
  const router = useRouter();
  const [templateId, setTemplateId] = useState(initial.templateId);
  const [complaint, setComplaint] = useState(initial.chiefComplaint);
  const [data, setData] = useState<Record<string, unknown>>(initial.data);
  const [diagnosis, setDiagnosis] = useState<string[]>(initial.diagnosis);
  const [dxInput, setDxInput] = useState("");
  const [advice, setAdvice] = useState(initial.advice);
  const [followUp, setFollowUp] = useState(initial.followUpDate ?? "");
  const [rx, setRx] = useState<RxItem[]>(initial.rx);
  const [rxNotes, setRxNotes] = useState(initial.rxNotes);
  const [visible, setVisible] = useState(initial.rxPatientVisible);
  const [templates2, setTemplates2] = useState(rxTemplates);
  const [tplOpen, setTplOpen] = useState(false);
  const [tplName, setTplName] = useState("");
  const [tplShared, setTplShared] = useState(false);
  const [sop, setSop] = useState<Record<string, boolean | string>>(initial.sop);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // Unsaved notes kept in this tab: opening the patient's history or a report and coming back, or a
  // reload, doesn't lose them. (Saving stays a deliberate step: it issues the prescription.)
  const draft = useDraft(
    canWrite ? `consult:${appointmentId}` : null,
    { templateId, complaint, data, diagnosis, advice, followUp, rx, rxNotes, visible, sop },
    (d) => {
      setTemplateId(d.templateId && templates.some((t) => t.id === d.templateId) ? d.templateId : null);
      setComplaint(d.complaint);
      setData(d.data);
      setDiagnosis(d.diagnosis);
      setAdvice(d.advice);
      setFollowUp(d.followUp);
      setRx(d.rx);
      setRxNotes(d.rxNotes);
      setVisible(d.visible);
      setSop(d.sop);
    },
  );

  const template = templates.find((t) => t.id === templateId) ?? null;
  const setField = (key: string, value: unknown) => setData((d) => ({ ...d, [key]: value }));
  const setRxField = (i: number, key: keyof RxItem, value: string) => setRx((r) => r.map((x, j) => (j === i ? { ...x, [key]: value } : x)));
  const addDx = () => {
    const v = dxInput.trim();
    if (v && !diagnosis.includes(v)) setDiagnosis((d) => [...d, v]);
    setDxInput("");
  };

  function save(print: boolean) {
    setError(null);
    setNotice(null);
    start(async () => {
      const res = await sendWithDraft(draft, () => saveConsultation({
        appointmentId,
        templateId,
        chiefComplaint: complaint,
        data,
        diagnosis,
        advice,
        followUpDate: followUp || null,
        rx: rx.filter((r) => r.drug.trim()),
        rxNotes,
        rxPatientVisible: visible,
        sop,
      }));
      if (res.error) return setError(res.error);
      if (print && res.prescriptionId) router.push(`/prescriptions/${res.prescriptionId}`);
      else {
        setNotice("Saved.");
        // Re-render the page so "Finish the visit" and "Prescribe procedure" see the saved consultation.
        router.refresh();
      }
    });
  }

  const ro = !canWrite;
  return (
    <div className="flex flex-col gap-5">
      {!canWrite && <FormMessage>You can view this consultation but only doctors can change it.</FormMessage>}
      <DraftNotice draft={draft} />

      <Card className="p-5">
        <div className="grid gap-4 md:grid-cols-[1fr_2fr]">
          <Field label="Form" htmlFor="tpl">
            <Select id="tpl" value={templateId ?? ""} onChange={(e) => setTemplateId(e.target.value || null)} disabled={ro}>
              <option value="">No form (notes only)</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Chief complaint" htmlFor="cc" required>
            <Input id="cc" value={complaint} onChange={(e) => setComplaint(e.target.value)} disabled={ro} maxLength={500} />
          </Field>
        </div>

        {template && (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {template.schema.map((f) => {
              const id = `f-${f.key}`;
              const v = data[f.key];
              if (f.type === "checkbox")
                return (
                  <label key={f.key} className="flex items-center gap-2 self-end text-sm">
                    <input type="checkbox" checked={v === true} onChange={(e) => setField(f.key, e.target.checked)} disabled={ro} />
                    {f.label}
                  </label>
                );
              if (f.type === "multiselect") {
                const arr = Array.isArray(v) ? (v as string[]) : [];
                return (
                  <Field key={f.key} label={f.label} htmlFor={id} className="md:col-span-2">
                    <div id={id} className="flex flex-wrap gap-1.5">
                      {(f.options ?? []).map((o) => (
                        <button
                          key={o}
                          type="button"
                          disabled={ro}
                          aria-pressed={arr.includes(o)}
                          onClick={() => setField(f.key, arr.includes(o) ? arr.filter((x) => x !== o) : [...arr, o])}
                          className={cn("rounded-full border px-2.5 py-0.5 text-xs", arr.includes(o) ? "border-primary bg-primary-tint text-peacock-deep" : "border-border bg-surface text-text-muted")}
                        >
                          {o}
                        </button>
                      ))}
                    </div>
                  </Field>
                );
              }
              return (
                <Field key={f.key} label={f.label} htmlFor={id} hint={f.hint} className={f.type === "textarea" ? "md:col-span-2" : undefined}>
                  {f.type === "textarea" ? (
                    <Textarea id={id} value={String(v ?? "")} onChange={(e) => setField(f.key, e.target.value)} disabled={ro} />
                  ) : f.type === "select" ? (
                    <Select id={id} value={String(v ?? "")} onChange={(e) => setField(f.key, e.target.value)} disabled={ro}>
                      <option value="">—</option>
                      {(f.options ?? []).map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </Select>
                  ) : (
                    <Input id={id} type={f.type === "number" ? "number" : "text"} value={String(v ?? "")} onChange={(e) => setField(f.key, e.target.value)} disabled={ro} />
                  )}
                </Field>
              );
            })}
          </div>
        )}

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label="Diagnosis / assessment" htmlFor="dx" hint="Press Enter to add." required>
            <div className="flex flex-col gap-2">
              {diagnosis.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {diagnosis.map((d) => (
                    <span key={d} className="inline-flex items-center gap-1 rounded-full bg-primary-tint px-2.5 py-0.5 text-xs text-peacock-deep">
                      {d}
                      {!ro && (
                        <button type="button" onClick={() => setDiagnosis((x) => x.filter((y) => y !== d))} aria-label={`Remove ${d}`}>
                          <X className="size-3" aria-hidden />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              )}
              <Input id="dx" value={dxInput} onChange={(e) => setDxInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addDx())} onBlur={addDx} disabled={ro} />
            </div>
          </Field>
          <Field label="Follow-up date" htmlFor="fu">
            <Input id="fu" type="date" value={followUp} onChange={(e) => setFollowUp(e.target.value)} disabled={ro} />
          </Field>
          <Field label="Advice" htmlFor="adv" className="md:col-span-2">
            <Textarea id="adv" value={advice} onChange={(e) => setAdvice(e.target.value)} disabled={ro} maxLength={2000} />
          </Field>
          <Field
            label="Next step"
            htmlFor="next"
            hint={consultOutcomeOf(sop) === "consult_only" ? "Optional for a consultation-only visit." : "Needed when there is no follow-up date, e.g. treatment plan, procedure booked, review only."}
            className="md:col-span-2"
          >
            <Input id="next" list="next-steps" value={String(sop.next_step ?? "")} onChange={(e) => setSop((s) => ({ ...s, next_step: e.target.value }))} disabled={ro} maxLength={300} />
            <datalist id="next-steps">
              {["Consultation only — no procedure", "Procedure prescribed", "Medicines only", "Review on the follow-up date", "Counselling / quotation"].map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
          </Field>
        </div>
        <fieldset className="mt-5 rounded-[var(--radius-control)] border border-border bg-shell p-4">
          <legend className="px-1 text-[13px] font-semibold text-text">Outcome &amp; consultation SOP (Doctor SOP 4.1)</legend>
          {/* Consultation only skips the treatment steps; a prescribed procedure needs "Treatment recommended". */}
          <div role="radiogroup" aria-label="Outcome of this consultation" className="mb-3 grid gap-2 sm:grid-cols-2">
            {(Object.keys(CONSULT_OUTCOMES) as ConsultOutcome[]).map((k) => {
              const on = consultOutcomeOf(sop) === k;
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={ro}
                  onClick={() => setSop((x) => ({ ...x, outcome: k }))}
                  className={`rounded-[var(--radius-control)] border px-3 py-2 text-left text-sm transition-colors ${on ? "border-primary bg-primary-tint text-text" : "border-border bg-surface text-text-muted hover:border-primary/50"}`}
                >
                  <span className="block font-semibold text-text">{CONSULT_OUTCOMES[k].label}</span>
                  <span className="block text-xs">{CONSULT_OUTCOMES[k].hint}</span>
                </button>
              );
            })}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {consultStepsFor(consultOutcomeOf(sop)).map((s) => (
              <label key={s.key} className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={sop[s.key] === true} onChange={(e) => setSop((x) => ({ ...x, [s.key]: e.target.checked }))} disabled={ro} />
                <span>{s.label}</span>
              </label>
            ))}
          </div>
          {consultOutcomeOf(sop) === "treatment" ? (
            <p className="mt-2 text-xs text-text-muted">Informed consent (step 7) is captured on the patient&apos;s Consents tab by a clinical professional.</p>
          ) : (
            <p className="mt-2 text-xs text-text-muted">No procedure, so no treatment steps or consent are needed. Save, then finish the visit below.</p>
          )}
        </fieldset>
      </Card>

      <Card>
        <CardHeader
          eyebrow="Prescription"
          title="℞ Medicines"
          actions={
            canWrite &&
            templates2.length > 0 && (
              <Select
                aria-label="Apply a prescription template"
                className="h-9 w-56"
                value=""
                onChange={(e) => {
                  const t = templates2.find((x) => x.id === e.target.value);
                  if (t) setRx((cur) => [...cur.filter((r) => r.drug.trim()), ...t.items.map((i) => ({ ...EMPTY_RX, ...i }))]);
                }}
              >
                <option value="">Apply template…</option>
                {templates2.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                    {t.mine ? "" : " (shared)"}
                  </option>
                ))}
              </Select>
            )
          }
        />
        <datalist id="freq">{FREQUENCIES.map((f) => <option key={f} value={f} />)}</datalist>
        <datalist id="route">{ROUTES.map((f) => <option key={f} value={f} />)}</datalist>
        <datalist id="dose">{DOSES.map((f) => <option key={f} value={f} />)}</datalist>
        <datalist id="strength">{["mg", "mcg", "g", "ml", "mg/ml", "IU", "%"].map((f) => <option key={f} value={f} />)}</datalist>
        <div className="flex flex-col gap-3 p-5">
          {rx.map((r, i) => (
            <div key={i} className="grid gap-2 rounded-[var(--radius-control)] border border-border p-3 md:grid-cols-[2fr_1fr_1fr_1.3fr_1fr_auto]">
              <MedicinePicker
                value={r.drug}
                onChange={(text) => setRxField(i, "drug", text)}
                onPick={(m) =>
                  setRx((all) => all.map((x, j) => (j === i ? { ...x, drug: m.name, strength: x.strength.trim() ? x.strength : (m.strength ?? "") } : x)))
                }
                medicines={medicines}
                disabled={ro}
              />
              <Input aria-label="Strength" placeholder="Strength (mg, ml…)" list="strength" value={r.strength} onChange={(e) => setRxField(i, "strength", e.target.value)} disabled={ro} />
              <Input aria-label="Dose" placeholder="Dose (tablet, vial, ml…)" list="dose" value={r.dose} onChange={(e) => setRxField(i, "dose", e.target.value)} disabled={ro} />
              <Input aria-label="Frequency" placeholder="Frequency" list="freq" value={r.frequency} onChange={(e) => setRxField(i, "frequency", e.target.value)} disabled={ro} />
              <Input aria-label="Duration" placeholder="Duration" value={r.duration} onChange={(e) => setRxField(i, "duration", e.target.value)} disabled={ro} />
              <button type="button" disabled={ro} onClick={() => setRx((x) => (x.length > 1 ? x.filter((_, j) => j !== i) : [{ ...EMPTY_RX }]))} className="rounded-full p-2 text-text-muted hover:text-destructive" aria-label="Remove medicine">
                <Trash2 className="size-4" aria-hidden />
              </button>
              <Input aria-label="Route" placeholder="Route" list="route" value={r.route} onChange={(e) => setRxField(i, "route", e.target.value)} disabled={ro} className="md:col-span-1" />
              <Input aria-label="Instructions" placeholder="Instructions (e.g. after food)" value={r.instructions} onChange={(e) => setRxField(i, "instructions", e.target.value)} disabled={ro} className="md:col-span-4" />
            </div>
          ))}
          {canWrite && (
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" onClick={() => setRx((x) => [...x, { ...EMPTY_RX }])} className={buttonClass("secondary", "sm")}>
                <Plus className="size-4" aria-hidden /> Add medicine
              </button>
              {tplOpen ? (
                <span className="flex flex-wrap items-center gap-2 text-sm">
                  <Input aria-label="Template name" placeholder="Template name, e.g. Acne – mild" value={tplName} onChange={(e) => setTplName(e.target.value)} className="h-8 w-56" autoFocus />
                  {canShareTemplates && (
                    <label className="flex items-center gap-1.5 text-xs">
                      <input type="checkbox" checked={tplShared} onChange={(e) => setTplShared(e.target.checked)} /> Share with all doctors
                    </label>
                  )}
                  <button
                    type="button"
                    disabled={!tplName.trim()}
                    className={buttonClass("secondary", "xs")}
                    onClick={() => {
                      const name = tplName.trim();
                      const shared = canShareTemplates && tplShared;
                      const items = rx.filter((r) => r.drug.trim());
                      start(async () => {
                        const res = await saveRxTemplate(name, items, shared);
                        if (res.error) setError(res.error);
                        else if (res.id) {
                          setTemplates2((t) => [...t, { id: res.id!, name, items, mine: !shared }]);
                          setNotice(`Template "${name}" saved.`);
                          setTplOpen(false);
                          setTplName("");
                        }
                      });
                    }}
                  >
                    Save template
                  </button>
                  <button type="button" className={buttonClass("ghost", "xs")} onClick={() => setTplOpen(false)}>
                    Cancel
                  </button>
                </span>
              ) : (
                <button type="button" className={buttonClass("ghost", "sm")} onClick={() => setTplOpen(true)}>
                  Save as template
                </button>
              )}
            </div>
          )}
          <Textarea aria-label="Prescription notes" placeholder="Notes on the prescription (diet, skincare routine…)" value={rxNotes} onChange={(e) => setRxNotes(e.target.value)} disabled={ro} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} disabled={ro} />
            Show this prescription to the patient in the portal
          </label>
        </div>
      </Card>

      {(error || notice) && <FormMessage tone={error ? "error" : "success"}>{error ?? notice}</FormMessage>}
      {canWrite ? (
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={() => save(false)} disabled={pending}>
            Save
          </Button>
          <Button type="button" onClick={() => save(true)} disabled={pending}>
            <Printer className="size-4" aria-hidden /> {pending ? "Saving…" : "Save & print Rx"}
          </Button>
        </div>
      ) : (
        initial.prescriptionId && (
          <a href={`/prescriptions/${initial.prescriptionId}`} className={buttonClass("secondary", "md", "self-end")}>
            <Printer className="size-4" aria-hidden /> Print Rx
          </a>
        )
      )}
    </div>
  );
}
