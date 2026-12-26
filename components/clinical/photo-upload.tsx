"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Camera } from "lucide-react";
import Link from "@/components/ui/link";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { createClient } from "@/lib/supabase/client";
import { registerPhoto } from "@/app/(admin)/plans/actions";

const KINDS = { before: "Before", after: "After", during: "During", progress: "Progress", other: "Other" } as const;
const ANGLES = { front: "Front", left: "Left side", right: "Right side", top: "Top (scalp)", back: "Back", close_up: "Close-up", other: "Other" } as const;

/** Shrinks to ≤1600 px on the long side as JPEG before upload (phones take 4–12 MB photos). */
async function resize(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const width = Math.round(bmp.width * scale);
  const height = Math.round(bmp.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, width, height);
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), "image/jpeg", 0.86));
  return { blob, width, height };
}

export function PhotoUpload({
  businessId,
  patientId,
  branchId,
  appointmentId = null,
  onUploaded,
  blockedReason = null,
  blockedHref = null,
}: {
  businessId: string;
  patientId: string;
  branchId: string;
  appointmentId?: string | null;
  onUploaded?: (photo: { id: string; path: string }) => void;
  /** Set when a published photo consent exists and this patient hasn't signed the current version. */
  blockedReason?: string | null;
  /** Where staff fix the block (e.g. the Consents tab), shown as a link under the reason. */
  blockedHref?: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<keyof typeof KINDS>("before");
  const [angle, setAngle] = useState<keyof typeof ANGLES>("front");
  const [caption, setCaption] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (blockedReason)
    return (
      <span className="flex max-w-xs flex-col items-end gap-1 text-right text-xs text-status-no-show">
        {blockedReason}
        {blockedHref && (
          <Link href={blockedHref} className="font-semibold text-peacock hover:underline">
            Capture photo consent →
          </Link>
        )}
      </span>
    );
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "sm")}>
        <Camera className="size-3.5" aria-hidden /> Add photo
      </button>
    );

  return (
    <div className="flex w-full flex-col gap-3 rounded-[var(--radius-control)] border border-border bg-shell p-4">
      {error && <FormMessage>{error}</FormMessage>}
      <Input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(e) => setFile(e.target.files?.[0] ?? null)} aria-label="Photo file" />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Type" htmlFor="ph-kind">
          <Select id="ph-kind" value={kind} onChange={(e) => setKind(e.target.value as keyof typeof KINDS)}>
            {Object.entries(KINDS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Angle" htmlFor="ph-angle">
          <Select id="ph-angle" value={angle} onChange={(e) => setAngle(e.target.value as keyof typeof ANGLES)}>
            {Object.entries(ANGLES).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Caption" htmlFor="ph-cap">
          <Input id="ph-cap" value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={200} />
        </Field>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
        <span>The patient has given consent for clinical photographs.</span>
      </label>
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={!file || !consent || pending}
          onClick={() =>
            start(async () => {
              setError(null);
              try {
                const { blob, width, height } = await resize(file!);
                const path = `${businessId}/${patientId}/${crypto.randomUUID()}.jpg`;
                const supabase = createClient();
                const up = await supabase.storage.from("clinical-photos").upload(path, blob, { contentType: "image/jpeg", upsert: false });
                if (up.error) return setError("Upload failed. Check your connection and try again.");
                const res = await registerPhoto({ patientId, branchId, appointmentId, path, width, height, kind, angle, caption, consent: true });
                if (res.error || !res.id) return setError(res.error ?? "Couldn't save the photo.");
                onUploaded?.({ id: res.id, path });
                setOpen(false);
                setFile(null);
                setCaption("");
                setConsent(false);
                router.refresh();
              } catch {
                setError("This file couldn't be read as an image.");
              }
            })
          }
        >
          {pending ? "Uploading…" : "Upload"}
        </Button>
      </div>
    </div>
  );
}
