"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { PhotoExport } from "./photo-export";

export type GalleryPhoto = { id: string; url: string | null; kind: string; angle: string; caption: string | null; takenAt: string };

/** Grid of a patient's photos; pick two to compare before/after with a slider. */
export function PhotoGallery({ photos, canExport = false, clinicName = "" }: { photos: GalleryPhoto[]; canExport?: boolean; clinicName?: string }) {
  const [sel, setSel] = useState<string[]>([]);
  const [pos, setPos] = useState(50);
  const toggle = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id].slice(-2)));
  const [a, b] = sel.map((id) => photos.find((p) => p.id === id)!);
  const date = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

  return (
    <div className="flex flex-col gap-4">
      {a && b && (
        <div className="mx-auto w-full max-w-lg">
          <div className="relative aspect-[3/4] overflow-hidden rounded-[var(--radius-card)] border border-border bg-black">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={b.url ?? ""} alt="After" className="absolute inset-0 size-full object-cover" />
            <div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={a.url ?? ""} alt="Before" className="absolute inset-0 size-full object-cover" />
            </div>
            <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow" style={{ left: `${pos}%` }} />
            <span className="absolute left-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">{a.kind} · {date(a.takenAt)}</span>
            <span className="absolute right-2 top-2 rounded bg-black/60 px-2 py-0.5 text-xs text-white">{b.kind} · {date(b.takenAt)}</span>
          </div>
          <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(Number(e.target.value))} className="mt-2 w-full" aria-label="Compare slider" />
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-text-muted">{sel.length < 2 ? "Tap two photos to compare them side by side." : "Tap another photo to change the comparison."}</p>
        {canExport && sel.length > 0 && (
          <span className="flex gap-2">
            {sel.map((id) => {
              const ph = photos.find((p) => p.id === id);
              return ph ? <PhotoExport key={id} photo={ph} clinicName={clinicName} /> : null;
            })}
          </span>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {photos.map((p) => (
          <button key={p.id} type="button" onClick={() => toggle(p.id)} className={cn("group relative aspect-[3/4] overflow-hidden rounded-[var(--radius-control)] border-2", sel.includes(p.id) ? "border-primary" : "border-transparent")}>
            {p.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.url} alt={p.caption ?? `${p.kind} ${p.angle}`} className="size-full object-cover" />
            ) : (
              <span className="grid size-full place-items-center bg-surface-sunken text-xs text-text-muted">Unavailable</span>
            )}
            <span className="absolute inset-x-0 bottom-0 bg-black/55 px-1.5 py-0.5 text-left text-[10px] text-white">
              {p.kind} · {p.angle} · {date(p.takenAt)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
