"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { CONSENT_KINDS, CONSENT_LANGS, PHOTO_CONSENT_TEMPLATE, type ConsentKind, type ConsentLang } from "@/config/consents";
import { archiveConsent, newConsentVersion, publishConsent, saveConsentDraft } from "../../consents/actions";

type Draft = { id: string | null; kind: ConsentKind; lang: ConsentLang; serviceId: string | null; title: string; body: string };

export function ConsentEditor({ services, initial }: { services: { id: string; name: string }[]; initial: Draft | null }) {
  const router = useRouter();
  const [d, setD] = useState<Draft>(initial ?? { id: null, kind: "photo", lang: "en", serviceId: null, title: "Consent for clinical photography", body: PHOTO_CONSENT_TEMPLATE });
  const [msg, setMsg] = useState<{ tone: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));

  const save = (thenPublish: boolean) =>
    start(async () => {
      setMsg(null);
      const res = await saveConsentDraft(d);
      if (res.error || !res.id) return setMsg({ tone: "error", text: res.error ?? "Couldn't save." });
      if (thenPublish) {
        const pub = await publishConsent(res.id);
        if (pub.error) return setMsg({ tone: "error", text: pub.error });
      }
      router.push("/settings/consents");
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-4 p-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Type" htmlFor="cf-kind" hint={CONSENT_KINDS[d.kind].hint}>
          <Select id="cf-kind" value={d.kind} onChange={(e) => set({ kind: e.target.value as ConsentKind })}>
            {Object.entries(CONSENT_KINDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Language" htmlFor="cf-lang" hint="Publish one per language the patients read.">
          <Select id="cf-lang" value={d.lang} onChange={(e) => set({ lang: e.target.value as ConsentLang })}>
            {Object.entries(CONSENT_LANGS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        {d.kind === "procedure" && (
          <Field label="Procedure" htmlFor="cf-svc" required>
            <Select id="cf-svc" value={d.serviceId ?? ""} onChange={(e) => set({ serviceId: e.target.value || null })}>
              <option value="">Choose…</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      <Field label="Title" htmlFor="cf-title" required>
        <Input id="cf-title" value={d.title} onChange={(e) => set({ title: e.target.value })} maxLength={120} />
      </Field>
      <Field label="Consent text" htmlFor="cf-body" hint="Shown to the patient in full before they sign." required>
        <Textarea id="cf-body" rows={14} value={d.body} onChange={(e) => set({ body: e.target.value })} maxLength={20000} />
      </Field>
      {msg && <FormMessage tone={msg.tone}>{msg.text}</FormMessage>}
      <div className="flex flex-wrap justify-end gap-2">
        <Link href="/settings/consents" className="inline-flex h-10 items-center px-4 text-sm font-semibold text-text-muted hover:text-text">
          Cancel
        </Link>
        <Button type="button" variant="secondary" disabled={pending} onClick={() => save(false)}>
          Save draft
        </Button>
        <Button type="button" disabled={pending} onClick={() => save(true)}>
          {pending ? "Saving…" : "Save & publish"}
        </Button>
      </div>
    </div>
  );
}

export function ConsentRowActions({ id, status }: { id: string; status: "draft" | "published" | "archived" }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; id?: string }>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    start(async () => {
      const res = await fn();
      if (res.error) return setError(res.error);
      if (res.id) router.push(`/settings/consents?edit=${res.id}`);
      router.refresh();
    });
  };
  const btn = "text-sm font-semibold text-peacock hover:underline disabled:opacity-50";
  return (
    <span className="flex items-center gap-3">
      {error && <span className="text-xs text-destructive">{error}</span>}
      {status === "draft" && (
        <>
          <Link href={`/settings/consents?edit=${id}`} className={btn}>
            Edit
          </Link>
          <button type="button" disabled={pending} className={btn} onClick={() => run(() => publishConsent(id), "Publish this form? Its text can't be changed afterwards, and it replaces the current version.")}>
            Publish
          </button>
        </>
      )}
      {status !== "draft" && (
        <button type="button" disabled={pending} className={btn} onClick={() => run(() => newConsentVersion(id))}>
          New version
        </button>
      )}
      {status === "published" && (
        <button type="button" disabled={pending} className="text-sm font-semibold text-destructive hover:underline disabled:opacity-50" onClick={() => run(() => archiveConsent(id), "Withdraw this form? Patients won't be asked to sign it any more. For photo consent, this also switches the photo gate off.")}>
          Withdraw
        </button>
      )}
    </span>
  );
}
