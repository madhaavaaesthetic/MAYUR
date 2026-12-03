"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PenLine } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { CONSENT_METHODS, SIGNER_RELATIONS, type ConsentMethod } from "@/config/consents";
import { captureConsent, sendConsentOtp } from "@/app/(admin)/consents/actions";
import { SignaturePad, type Strokes } from "./signature-pad";

export type CaptureDoc = { id: string; title: string; body: string; version: number; lang: string };

/** Shows the full consent text, then records the patient's acceptance by signature, SMS code or witnessed paper form. */
export function ConsentCapture({
  doc,
  patientId,
  patientName,
  branchId,
  hasPhone,
  appointmentId = null,
  label = "Capture",
}: {
  doc: CaptureDoc;
  patientId: string;
  patientName: string;
  branchId: string;
  hasPhone: boolean;
  appointmentId?: string | null;
  label?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<ConsentMethod>("signature");
  const [name, setName] = useState(patientName);
  const [relation, setRelation] = useState<keyof typeof SIGNER_RELATIONS>("self");
  const [strokes, setStrokes] = useState<Strokes>([]);
  const [otpReq, setOtpReq] = useState<{ id: string; masked: string } | null>(null);
  const [otp, setOtp] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // Recorded in this session: say so straight away (the refreshed list can lag) and don't offer a second capture.
  const [done, setDone] = useState(false);

  if (done)
    return <span className="rounded-full bg-status-completed-tint px-2.5 py-0.5 text-xs font-semibold text-status-completed">Signed just now</span>;

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "sm")}>
        <PenLine className="size-3.5" aria-hidden /> {label}
      </button>
    );

  const ready = agreed && name.trim().length >= 2 && (method === "signature" ? strokes.length > 0 : method === "otp" ? !!otpReq && otp.length >= 4 : true);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={doc.title}>
      <div className="flex max-h-[95vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[var(--radius-card)] bg-surface shadow-[var(--shadow-pop)] sm:rounded-[var(--radius-card)]">
        <div className="border-b border-border px-5 py-4">
          <p className="eyebrow">Consent · v{doc.version}</p>
          <h2 className="font-display text-xl text-text">{doc.title}</h2>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="mb-5 whitespace-pre-wrap rounded-[var(--radius-control)] bg-shell p-4 text-sm leading-relaxed text-text">{doc.body}</div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Signed by" htmlFor="cc-name" required>
              <Input id="cc-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
            </Field>
            <Field label="Relation to patient" htmlFor="cc-rel">
              <Select id="cc-rel" value={relation} onChange={(e) => setRelation(e.target.value as keyof typeof SIGNER_RELATIONS)}>
                {Object.entries(SIGNER_RELATIONS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5" role="radiogroup" aria-label="How the patient agrees">
            {(Object.keys(CONSENT_METHODS) as ConsentMethod[])
              .filter((m) => m !== "otp" || hasPhone)
              .map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={method === m}
                  onClick={() => setMethod(m)}
                  className={method === m ? "rounded-full bg-peacock px-3.5 py-1.5 text-sm font-semibold text-white" : "rounded-full bg-surface-sunken px-3.5 py-1.5 text-sm font-semibold text-text-muted"}
                >
                  {CONSENT_METHODS[m]}
                </button>
              ))}
          </div>
          <div className="mt-3">
            {method === "signature" && <SignaturePad value={strokes} onChange={setStrokes} />}
            {method === "otp" && (
              <div className="flex flex-wrap items-end gap-3">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  pending={pending}
                  onClick={() =>
                    start(async () => {
                      setError(null);
                      const res = await sendConsentOtp(patientId, doc.id);
                      if (res.error || !res.requestId) return setError(res.error ?? "Couldn't send the code.");
                      setOtpReq({ id: res.requestId, masked: res.masked ?? "" });
                    })
                  }
                >
                  {otpReq ? "Send again" : "Send code by SMS"}
                </Button>
                {otpReq && (
                  <Field label={`Code sent to ${otpReq.masked}`} htmlFor="cc-otp">
                    <Input id="cc-otp" inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} className="w-32 tracking-widest" />
                  </Field>
                )}
              </div>
            )}
            {method === "witnessed" && <p className="text-sm text-text-muted">Use this when the patient signed the printed form. Keep the paper copy; you are recorded as the witness.</p>}
          </div>
          <label className="mt-4 flex items-start gap-2 text-sm">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1" />
            <span>The patient (or their representative) has read this form, had the chance to ask questions, and agrees to it.</span>
          </label>
          {error && (
            <div className="mt-3">
              <FormMessage>{error}</FormMessage>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!ready || pending}
            onClick={() =>
              start(async () => {
                setError(null);
                const res = await captureConsent({
                  patientId,
                  branchId,
                  documentId: doc.id,
                  appointmentId,
                  signerName: name,
                  signerRelation: relation,
                  method,
                  strokes: method === "signature" ? strokes : null,
                  otpRequestId: method === "otp" ? otpReq?.id ?? null : null,
                  otp: method === "otp" ? otp : null,
                });
                if (res.error) return setError(res.error);
                setDone(true);
                setOpen(false);
                setStrokes([]);
                setOtp("");
                setOtpReq(null);
                setAgreed(false);
                router.refresh();
              })
            }
          >
            {pending ? "Saving…" : "Record consent"}
          </Button>
        </div>
      </div>
    </div>
  );
}
