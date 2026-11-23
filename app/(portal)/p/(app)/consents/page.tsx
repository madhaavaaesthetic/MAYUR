import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { CheckCircle2 } from "lucide-react";
import { Badge, Card, CardHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { fmtWhen, requirePatient } from "@/lib/portal";
import { pendingConsents } from "@/lib/portal-consents";
import { ConsentSigner } from "./consent-signer";

export const metadata: Metadata = { title: "Consent forms" };

const KIND: Record<string, string> = { general: "General", treatment: "Treatment", procedure: "Procedure", photo: "Photos" };

/** Forms to read and sign before upcoming visits. Signed copies are listed on Treatments & Rx. */
export default async function ConsentsPage() {
  const me = await requirePatient();
  const forms = await pendingConsents(me.patientId, me.patient.business_id);
  const forOther = me.selfId !== me.patientId;
  const signerName = me.profiles.find((p) => p.id === me.selfId)?.name ?? me.patient.full_name;
  if (!forms.length) {
    return (
      <Card className="flex flex-col items-center gap-3 p-8 text-center">
        <CheckCircle2 className="size-10 text-status-completed" aria-hidden />
        <h1 className="font-display text-xl">No forms to sign</h1>
        <p className="max-w-sm text-sm text-text-muted">When a visit needs a consent form, it shows up here so you can read it at home and sign on your phone.</p>
        <Link href="/p/treatments" className={buttonClass("secondary", "sm")}>
          See signed forms
        </Link>
      </Card>
    );
  }
  return (
    <>
      <div>
        <h1 className="font-display text-2xl">Consent forms</h1>
        <p className="mt-1 text-sm text-text-muted">
          Read each form carefully and sign below it. You can still ask the doctor anything before the treatment{forOther ? `; you are signing for ${me.patient.full_name}` : ""}.
        </p>
      </div>
      {forms.map((f, i) => {
        const w = f.appointment ? fmtWhen(f.appointment.starts_at) : null;
        return (
          <Card key={f.id} id={f.id}>
            <CardHeader
              eyebrow={`Form ${i + 1} of ${forms.length} · ${KIND[f.kind] ?? f.kind}${f.optional ? " · optional" : ""}`}
              title={f.title}
              actions={f.optional ? <Badge tone="neutral">Optional</Badge> : <Badge tone="warning">To sign</Badge>}
            />
            <div className="flex flex-col gap-4 px-5 pb-5">
              {f.appointment && w && (
                <p className="text-xs text-text-muted">
                  For your visit on {w.day} · {w.time}
                  {f.appointment.services.length ? ` · ${f.appointment.services.join(", ")}` : ""}
                </p>
              )}
              <div className="max-h-[50vh] overflow-y-auto whitespace-pre-line rounded-[var(--radius-control)] border border-border bg-surface-sunken p-4 text-sm leading-relaxed">{f.body}</div>
              <p className="text-[11px] text-text-faint">Version {f.version}</p>
              <ConsentSigner documentId={f.id} defaultName={signerName} forOther={forOther} />
            </div>
          </Card>
        );
      })}
    </>
  );
}
