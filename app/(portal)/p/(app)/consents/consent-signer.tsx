"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { SignaturePad, type Strokes } from "@/components/clinical/signature-pad";
import { signMyConsent } from "../../portal-actions";

const RELATIONS = [
  ["parent", "Parent"],
  ["guardian", "Guardian"],
  ["spouse", "Spouse"],
  ["other", "Other family member"],
] as const;

/** Read → tick → type name → sign. One form at a time; the page reloads to the next one. */
export function ConsentSigner({ documentId, defaultName, forOther }: { documentId: string; defaultName: string; forOther: boolean }) {
  const router = useRouter();
  const [strokes, setStrokes] = useState<Strokes>([]);
  const [name, setName] = useState(forOther ? "" : defaultName);
  const [relation, setRelation] = useState("");
  const [agree, setAgree] = useState(false);
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const sign = () => {
    setMsg(null);
    start(async () => {
      const r = await signMyConsent({ documentId, signerName: name, signerRelation: (relation || undefined) as "parent" | "guardian" | "spouse" | "other" | undefined, agree: agree as true, strokes });
      if (r.error) setMsg({ tone: "error", text: r.error });
      else {
        setMsg({ tone: "success", text: r.ok ?? "Signed." });
        router.refresh();
      }
    });
  };
  return (
    <div className="flex flex-col gap-4">
      {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
      <label className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border border-border p-3.5 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary-tint">
        <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--color-primary)]" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>I have read this form, I understand it, and I agree. I know I can ask the doctor any questions before the treatment.</span>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={forOther ? "Your full name (signing for the patient)" : "Your full name"} htmlFor={`signer-${documentId}`} required>
          <Input id={`signer-${documentId}`} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className="text-base" />
        </Field>
        {forOther && (
          <Field label="Relation to the patient" htmlFor={`rel-${documentId}`} required>
            <Select id={`rel-${documentId}`} value={relation} onChange={(e) => setRelation(e.target.value)} className="text-base">
              <option value="">Choose…</option>
              {RELATIONS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      <div>
        <p className="mb-1.5 text-[13px] font-semibold">
          Signature <span className="text-destructive">*</span>
        </p>
        <SignaturePad value={strokes} onChange={setStrokes} height={170} />
      </div>
      <Button type="button" onClick={sign} pending={pending} disabled={!agree || strokes.length === 0 || name.trim().length < 2} className="w-full sm:w-auto sm:self-start">
        {pending ? "Saving…" : "Sign form"}
      </Button>
    </div>
  );
}
