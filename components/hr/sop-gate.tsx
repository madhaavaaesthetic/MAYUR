"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FormMessage, Select } from "@/components/ui/form";
import { SignaturePad, type Strokes } from "@/components/clinical/signature-pad";
import { acknowledgeSop } from "@/app/(admin)/hr/actions";

/** SOP 17.2 / 18: every employee reads and signs their role's SOP before working in MAYUR. */
export function SopGate({
  doc,
  downloadUrl,
  employee,
  branches,
  defaultBranchId,
}: {
  doc: { id: string; title: string; version: string; effectiveDate: string; approvedBy: string | null };
  downloadUrl: string | null;
  employee: { name: string; designation: string; manager: string | null };
  branches: { id: string; name: string }[];
  defaultBranchId: string;
}) {
  const router = useRouter();
  const [opened, setOpened] = useState(false);
  const [read, setRead] = useState(false);
  const [branchId, setBranchId] = useState(defaultBranchId);
  const [strokes, setStrokes] = useState<Strokes>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="mx-auto max-w-2xl">
      <p className="eyebrow">Before you start</p>
      <h1 className="mb-2 font-display text-3xl text-text">Read and acknowledge your SOP</h1>
      <p className="mb-5 text-sm text-text-muted">
        Every employee must read the Standard Operating Procedures for their role and sign the acknowledgement before using MAYUR (SOP §17–18). The software then guides you through these procedures step by step.
      </p>
      <Card className="flex flex-col gap-4 p-5">
        <div className="flex items-center gap-3 rounded-[var(--radius-control)] bg-surface-sunken p-3">
          <FileText className="size-8 text-peacock" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-text">{doc.title}</p>
            <p className="text-xs text-text-muted">
              Version {doc.version} · effective {new Date(doc.effectiveDate).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
              {doc.approvedBy ? ` · approved by ${doc.approvedBy}` : ""}
            </p>
          </div>
          {downloadUrl && (
            <a href={downloadUrl} target="_blank" rel="noreferrer" onClick={() => setOpened(true)} className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-white">
              Open SOP
            </a>
          )}
        </div>
        <dl className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-text-muted">Employee</dt>
            <dd>{employee.name}</dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">Designation</dt>
            <dd>{employee.designation}</dd>
          </div>
          <div>
            <dt className="text-xs text-text-muted">Reporting manager</dt>
            <dd>{employee.manager ?? "—"}</dd>
          </div>
        </dl>
        <Field label="Branch" htmlFor="ack-branch">
          <Select id="ack-branch" value={branchId} onChange={(e) => setBranchId(e.target.value)}>
            {branches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={read} disabled={!opened && !!downloadUrl} onChange={(e) => setRead(e.target.checked)} />
          <span>
            I acknowledge that I have received, read and understood the Standard Operating Procedures applicable to my role. I agree to follow the clinic&apos;s policies, patient safety requirements, hygiene standards and professional conduct guidelines.
            {!opened && downloadUrl && <span className="block text-xs text-text-muted">Open the SOP first.</span>}
          </span>
        </label>
        <div>
          <p className="mb-1.5 text-[13px] font-semibold text-text">Employee signature</p>
          <SignaturePad value={strokes} onChange={setStrokes} height={150} />
        </div>
        {error && <FormMessage>{error}</FormMessage>}
        <Button
          type="button"
          disabled={!read || !strokes.length || pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const res = await acknowledgeSop(doc.id, branchId, strokes);
              if (res.error) setError(res.error);
              else router.refresh();
            })
          }
        >
          {pending ? "Saving…" : "Sign and continue"}
        </Button>
      </Card>
    </div>
  );
}
