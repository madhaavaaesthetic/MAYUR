"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Download } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { PHOTO_EXPORT_PURPOSES, type PhotoExportPurpose } from "@/config/consents";
import { logPhotoExport } from "@/app/(admin)/consents/actions";
import { cn } from "@/lib/utils";
import type { GalleryPhoto } from "./photo-gallery";

type Box = { x: number; y: number; w: number; h: number }; // 0–1 of the image
type Mode = "none" | "bar" | "pixelate";

/** Draws the export: photo, identity masks, watermark. Pure so preview and download match exactly. */
function render(c: HTMLCanvasElement, img: HTMLImageElement, boxes: Box[], mode: Mode, watermark: string | null) {
  const W = img.naturalWidth;
  const H = img.naturalHeight;
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0);
  for (const b of mode === "none" ? [] : boxes) {
    const x = Math.round(b.x * W);
    const y = Math.round(b.y * H);
    const w = Math.max(1, Math.round(b.w * W));
    const h = Math.max(1, Math.round(b.h * H));
    if (mode === "bar") {
      g.fillStyle = "#000";
      g.fillRect(x, y, w, h);
    } else {
      // Pixelate: shrink the region to a few blocks, then scale back up without smoothing.
      const block = Math.max(8, Math.round(Math.max(W, H) / 60));
      const t = document.createElement("canvas");
      t.width = Math.max(1, Math.ceil(w / block));
      t.height = Math.max(1, Math.ceil(h / block));
      const tg = t.getContext("2d")!;
      tg.drawImage(c, x, y, w, h, 0, 0, t.width, t.height);
      g.imageSmoothingEnabled = false;
      g.drawImage(t, 0, 0, t.width, t.height, x, y, w, h);
      g.imageSmoothingEnabled = true;
    }
  }
  if (watermark) {
    const size = Math.max(14, Math.round(Math.min(W, H) / 28));
    g.save();
    g.font = `600 ${size}px system-ui, sans-serif`;
    g.fillStyle = "rgba(255,255,255,0.22)";
    g.translate(W / 2, H / 2);
    g.rotate(-Math.PI / 6);
    const step = size * 7;
    for (let yy = -H; yy < H; yy += step) for (let xx = -W; xx < W; xx += step * 2.2) g.fillText(watermark, xx, yy);
    g.restore();
    g.font = `600 ${size}px system-ui, sans-serif`;
    const tw = g.measureText(watermark).width;
    g.fillStyle = "rgba(0,0,0,0.5)";
    g.fillRect(W - tw - size * 1.6, H - size * 2.2, tw + size, size * 1.6);
    g.fillStyle = "#fff";
    g.fillText(watermark, W - tw - size * 1.1, H - size * 1.05);
  }
}

export function PhotoExport({ photo, clinicName }: { photo: GalleryPhoto; clinicName: string }) {
  const [open, setOpen] = useState(false);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [mode, setMode] = useState<Mode>("bar");
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [draft, setDraft] = useState<Box | null>(null);
  const [wm, setWm] = useState(true);
  const [wmText, setWmText] = useState(clinicName);
  const [purpose, setPurpose] = useState<PhotoExportPurpose>("patient");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const canvas = useRef<HTMLCanvasElement>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!open || !photo.url) return;
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => setImg(i);
    i.onerror = () => setLoadError(true);
    i.src = photo.url;
  }, [open, photo.url]);

  useEffect(() => {
    if (img && canvas.current) render(canvas.current, img, draft ? [...boxes, draft] : boxes, mode, wm && wmText.trim() ? wmText.trim() : null);
  }, [img, boxes, draft, mode, wm, wmText]);

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "sm")} disabled={!photo.url}>
        <Download className="size-3.5" aria-hidden /> Export
      </button>
    );

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const needsMask = purpose === "marketing" || purpose === "conference";
  const anonymized = mode !== "none" && boxes.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Export photo">
      <div className="flex max-h-[95vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-[var(--radius-card)] bg-surface sm:rounded-[var(--radius-card)]">
        <div className="grid flex-1 gap-4 overflow-y-auto p-5 md:grid-cols-[1fr_280px]">
          <div>
            {loadError ? (
              <FormMessage>The photo couldn&apos;t be loaded for export. Reload the page and try again.</FormMessage>
            ) : !img ? (
              <p className="text-sm text-text-muted">Loading photo…</p>
            ) : (
              <canvas
                ref={canvas}
                className={cn("mx-auto block max-h-[60vh] w-auto max-w-full rounded-[var(--radius-control)]", mode !== "none" && "cursor-crosshair")}
                style={{ touchAction: "none" }}
                onPointerDown={(e) => {
                  if (mode === "none") return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  origin.current = pos(e);
                }}
                onPointerMove={(e) => {
                  if (!origin.current) return;
                  const p = pos(e);
                  const o = origin.current;
                  setDraft({ x: Math.min(o.x, p.x), y: Math.min(o.y, p.y), w: Math.abs(p.x - o.x), h: Math.abs(p.y - o.y) });
                }}
                onPointerUp={() => {
                  if (draft && draft.w > 0.01 && draft.h > 0.005) setBoxes((b) => [...b, draft].slice(-10));
                  setDraft(null);
                  origin.current = null;
                }}
              />
            )}
            <p className="mt-2 text-xs text-text-muted">
              {mode === "none" ? "Choose an eye bar or pixelate to hide identity." : "Drag across the eyes or face to cover them. Drag again to add more areas."}
            </p>
          </div>
          <div className="flex flex-col gap-3">
            <p className="font-display text-lg text-text">Export photo</p>
            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-text">Hide identity</p>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["bar", "Eye bar"],
                    ["pixelate", "Pixelate"],
                    ["none", "None"],
                  ] as const
                ).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setMode(k)} className={cn("rounded-full px-3 py-1 text-xs font-semibold", mode === k ? "bg-peacock text-white" : "bg-surface-sunken text-text-muted")}>
                    {l}
                  </button>
                ))}
              </div>
              {boxes.length > 0 && (
                <button type="button" onClick={() => setBoxes([])} className="mt-1.5 text-xs font-semibold text-peacock hover:underline">
                  Clear {boxes.length} area{boxes.length === 1 ? "" : "s"}
                </button>
              )}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={wm} onChange={(e) => setWm(e.target.checked)} /> Watermark
            </label>
            {wm && <Input value={wmText} onChange={(e) => setWmText(e.target.value)} maxLength={60} aria-label="Watermark text" />}
            <Field label="Purpose" htmlFor="pe-purpose" hint="Recorded with your name in the export log.">
              <Select id="pe-purpose" value={purpose} onChange={(e) => setPurpose(e.target.value as PhotoExportPurpose)}>
                {Object.entries(PHOTO_EXPORT_PURPOSES).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            {needsMask && !anonymized && <p className="text-xs text-status-no-show">Marketing and conference use need the patient&apos;s identity hidden.</p>}
            {error && <FormMessage>{error}</FormMessage>}
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <Button type="button" variant="ghost" size="sm" onClick={() => (setOpen(false), setBoxes([]), setError(null))}>
            Close
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!img || pending || (needsMask && !anonymized)}
            onClick={() =>
              start(async () => {
                setError(null);
                const c = document.createElement("canvas");
                render(c, img!, boxes, mode, wm && wmText.trim() ? wmText.trim() : null);
                let blob: Blob | null = null;
                try {
                  blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.9));
                } catch {
                  blob = null;
                }
                if (!blob) return setError("This browser couldn't prepare the file.");
                const res = await logPhotoExport({ photoId: photo.id, watermarked: wm && !!wmText.trim(), anonymized, purpose });
                if (res.error) return setError(res.error);
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = `photo-${photo.kind}-${photo.takenAt.slice(0, 10)}.jpg`;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 5000);
              })
            }
          >
            {pending ? "Preparing…" : "Download"}
          </Button>
        </div>
      </div>
    </div>
  );
}
