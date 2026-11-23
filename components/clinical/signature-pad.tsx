"use client";

import { useEffect, useRef } from "react";
import { buttonClass } from "@/components/ui/button";

/** Flat stroke list: each stroke is [x0, y0, x1, y1, …] normalised to 0–1 of the pad. */
export type Strokes = number[][];

/** Finger/stylus/mouse signature box. Stores vector strokes (small, re-drawable at any size). */
export function SignaturePad({ value, onChange, height = 180 }: { value: Strokes; onChange: (s: Strokes) => void; height?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<number[] | null>(null);
  const strokes = useRef<Strokes>(value);
  strokes.current = value;

  const redraw = () => {
    const c = canvas.current;
    if (!c) return;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.strokeStyle = "#1b2a4a";
    g.lineWidth = 2.2;
    g.lineCap = "round";
    g.lineJoin = "round";
    for (const s of [...strokes.current, ...(drawing.current ? [drawing.current] : [])]) {
      g.beginPath();
      for (let i = 0; i < s.length; i += 2) {
        const x = s[i]! * w;
        const y = s[i + 1]! * h;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      if (s.length === 2) g.lineTo(s[0]! * w + 0.1, s[1]! * h + 0.1);
      g.stroke();
    }
  };

  useEffect(redraw);
  useEffect(() => {
    const onResize = () => redraw();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  });

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))] as const;
  };

  return (
    <div className="flex flex-col gap-1.5">
      <canvas
        ref={canvas}
        style={{ height, touchAction: "none" }}
        className="w-full cursor-crosshair rounded-[var(--radius-control)] border-2 border-dashed border-border bg-white"
        aria-label="Signature box"
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drawing.current = [...point(e)];
          redraw();
        }}
        onPointerMove={(e) => {
          if (!drawing.current || drawing.current.length > 2990) return;
          drawing.current.push(...point(e));
          redraw();
        }}
        onPointerUp={() => {
          if (drawing.current && strokes.current.length < 60) onChange([...strokes.current, drawing.current]);
          drawing.current = null;
        }}
        onPointerCancel={() => {
          drawing.current = null;
          redraw();
        }}
      />
      <div className="flex justify-between text-xs text-text-muted">
        <span>Sign inside the box with a finger, stylus or mouse.</span>
        <button type="button" onClick={() => onChange([])} className={buttonClass("ghost", "xs")}>
          Clear
        </button>
      </div>
    </div>
  );
}

/** Static render of saved strokes (for the consent record). */
export function SignatureView({ strokes, className }: { strokes: Strokes; className?: string }) {
  return (
    <svg viewBox="0 0 400 180" preserveAspectRatio="none" className={className} aria-label="Signature">
      {strokes.map((s, i) => (
        <polyline
          key={i}
          fill="none"
          stroke="#1b2a4a"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          points={Array.from({ length: s.length / 2 }, (_, j) => `${s[j * 2]! * 400},${s[j * 2 + 1]! * 180}`).join(" ")}
        />
      ))}
    </svg>
  );
}
