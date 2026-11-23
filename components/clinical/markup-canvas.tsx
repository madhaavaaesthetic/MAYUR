"use client";

import { useRef, useState } from "react";
import { ArrowUpRight, Circle, MapPin, PenLine, Type, Undo2, Trash } from "lucide-react";
import { cn } from "@/lib/utils";

/** One drawn mark. Points are normalised (0–1) so marks fit any display size. */
export type Mark = { id: string; tool: "pen" | "arrow" | "circle" | "text" | "pin"; points: number[]; color: string; label?: string; itemId?: string };
type Tool = Mark["tool"];

const W = 1000;
const H = 1333; // 3:4 portrait, like a face photo
const COLORS = ["#16a34a", "#dc2626", "#1d63ac", "#f26a21", "#7c3aed", "#111827"];
const TOOLS: { tool: Tool; label: string; icon: typeof PenLine }[] = [
  { tool: "arrow", label: "Arrow", icon: ArrowUpRight },
  { tool: "pen", label: "Draw", icon: PenLine },
  { tool: "circle", label: "Circle", icon: Circle },
  { tool: "pin", label: "Numbered pin", icon: MapPin },
  { tool: "text", label: "Text", icon: Type },
];

/** Simple anatomical outlines used when there is no photo yet. */
function Diagram({ kind }: { kind: string }) {
  const s = { fill: "none", stroke: "#b8a89a", strokeWidth: 5, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (kind === "scalp_top")
    return (
      <g {...s}>
        <ellipse cx="500" cy="660" rx="330" ry="420" />
        <path d="M500 250 C470 450 470 850 500 1080" strokeDasharray="14 14" />
        <path d="M230 520 C360 470 640 470 770 520" strokeDasharray="14 14" />
        <text x="500" y="200" textAnchor="middle" fontSize="40" fill="#b8a89a" stroke="none">Front (hairline)</text>
        <text x="500" y="1140" textAnchor="middle" fontSize="40" fill="#b8a89a" stroke="none">Back (donor area)</text>
      </g>
    );
  // face_front (default)
  return (
    <g {...s}>
      <path d="M500 140 C760 140 820 380 815 600 C810 830 700 1050 500 1110 C300 1050 190 830 185 600 C180 380 240 140 500 140 Z" />
      <path d="M185 560 C150 560 140 680 195 720" />
      <path d="M815 560 C850 560 860 680 805 720" />
      <path d="M260 330 C330 250 670 250 740 330" strokeDasharray="12 12" />
      <path d="M300 520 C350 490 410 490 450 515" />
      <path d="M550 515 C590 490 650 490 700 520" />
      <path d="M320 590 C360 565 420 565 445 592 C420 612 360 612 320 590 Z" />
      <path d="M555 592 C580 565 640 565 680 590 C640 612 580 612 555 592 Z" />
      <path d="M500 600 L480 790 C495 805 520 805 535 792" />
      <path d="M410 900 C460 880 540 880 590 900 C545 945 455 945 410 900 Z" />
      <path d="M380 1090 L370 1300 M620 1090 L630 1300" />
    </g>
  );
}

export function MarkupCanvas({
  imageUrl,
  diagram = "face_front",
  marks,
  onChange,
  readOnly = false,
  activeItemId,
  pinLabelFor,
}: {
  imageUrl: string | null;
  diagram?: string;
  marks: Mark[];
  onChange?: (marks: Mark[]) => void;
  readOnly?: boolean;
  /** Pins dropped while an item is selected are linked to it. */
  activeItemId?: string | null;
  /** Label shown in a pin (e.g. the item's number). */
  pinLabelFor?: (mark: Mark) => string;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [tool, setTool] = useState<Tool>("arrow");
  const [color, setColor] = useState(COLORS[0]!);
  const [draft, setDraft] = useState<Mark | null>(null);

  const pt = (e: React.PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))] as const;
  };
  const add = (m: Mark) => onChange?.([...marks, m]);
  const newId = () => Math.random().toString(36).slice(2, 10);

  function down(e: React.PointerEvent) {
    if (readOnly) return;
    const [x, y] = pt(e);
    if (tool === "text") {
      const label = window.prompt("Text to place:")?.trim();
      if (label) add({ id: newId(), tool, points: [x, y], color, label: label.slice(0, 60) });
      return;
    }
    if (tool === "pin") {
      add({ id: newId(), tool, points: [x, y], color, itemId: activeItemId ?? undefined });
      return;
    }
    (e.target as Element).setPointerCapture?.(e.pointerId);
    setDraft({ id: newId(), tool, points: [x, y, x, y], color });
  }
  function move(e: React.PointerEvent) {
    if (!draft) return;
    const [x, y] = pt(e);
    setDraft((d) => (d ? { ...d, points: d.tool === "pen" ? [...d.points, x, y] : [d.points[0]!, d.points[1]!, x, y] } : d));
  }
  function up() {
    if (!draft) return;
    const [x1, y1, x2, y2] = [draft.points[0]!, draft.points[1]!, draft.points.at(-2)!, draft.points.at(-1)!];
    if (Math.hypot(x2 - x1, y2 - y1) > 0.01 || draft.points.length > 6) add(draft);
    setDraft(null);
  }

  function render(m: Mark, key?: string) {
    const P = (i: number) => [m.points[i]! * W, m.points[i + 1]! * H] as const;
    const sw = 7;
    if (m.tool === "pen") {
      const d = m.points.reduce((acc, _, i) => (i % 2 ? acc : `${acc}${i ? " L" : "M"}${m.points[i]! * W} ${m.points[i + 1]! * H}`), "");
      return <path key={key ?? m.id} d={d} fill="none" stroke={m.color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" />;
    }
    if (m.tool === "arrow") {
      const [x1, y1] = P(0);
      const [x2, y2] = P(2);
      const a = Math.atan2(y2 - y1, x2 - x1);
      const h = 34;
      return (
        <g key={key ?? m.id} stroke={m.color} strokeWidth={sw} strokeLinecap="round" fill="none">
          <line x1={x1} y1={y1} x2={x2} y2={y2} />
          <path d={`M${x2 - h * Math.cos(a - 0.45)} ${y2 - h * Math.sin(a - 0.45)} L${x2} ${y2} L${x2 - h * Math.cos(a + 0.45)} ${y2 - h * Math.sin(a + 0.45)}`} />
        </g>
      );
    }
    if (m.tool === "circle") {
      const [x1, y1] = P(0);
      const [x2, y2] = P(2);
      return <circle key={key ?? m.id} cx={x1} cy={y1} r={Math.hypot(x2 - x1, y2 - y1)} fill="none" stroke={m.color} strokeWidth={sw} />;
    }
    if (m.tool === "text") {
      const [x, y] = P(0);
      return (
        <text key={key ?? m.id} x={x} y={y} fill={m.color} fontSize="44" fontWeight="700" paintOrder="stroke" stroke="#fff" strokeWidth="10">
          {m.label}
        </text>
      );
    }
    const [x, y] = P(0);
    const label = pinLabelFor?.(m) ?? "•";
    return (
      <g key={key ?? m.id}>
        <circle cx={x} cy={y} r="30" fill={m.color} stroke="#fff" strokeWidth="6" />
        <text x={x} y={y + 13} textAnchor="middle" fontSize="36" fontWeight="700" fill="#fff">
          {label}
        </text>
      </g>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label="Markup tools">
          {TOOLS.map((t) => (
            <button
              key={t.tool}
              type="button"
              title={t.label}
              aria-pressed={tool === t.tool}
              onClick={() => setTool(t.tool)}
              className={cn("rounded-[var(--radius-control)] border p-2", tool === t.tool ? "border-primary bg-primary-tint text-peacock-deep" : "border-border bg-surface text-text-muted")}
            >
              <t.icon className="size-4" aria-hidden />
              <span className="sr-only">{t.label}</span>
            </button>
          ))}
          <span className="mx-1 h-6 w-px bg-border" aria-hidden />
          {COLORS.map((c) => (
            <button key={c} type="button" title={c} aria-pressed={color === c} onClick={() => setColor(c)} className={cn("size-6 rounded-full border-2", color === c ? "border-text" : "border-white")} style={{ background: c }}>
              <span className="sr-only">Colour {c}</span>
            </button>
          ))}
          <span className="ml-auto flex gap-1">
            <button type="button" title="Undo" onClick={() => onChange?.(marks.slice(0, -1))} className="rounded-[var(--radius-control)] border border-border bg-surface p-2 text-text-muted" disabled={!marks.length}>
              <Undo2 className="size-4" aria-hidden />
              <span className="sr-only">Undo</span>
            </button>
            <button type="button" title="Clear all" onClick={() => marks.length && window.confirm("Remove all markings?") && onChange?.([])} className="rounded-[var(--radius-control)] border border-border bg-surface p-2 text-text-muted" disabled={!marks.length}>
              <Trash className="size-4" aria-hidden />
              <span className="sr-only">Clear</span>
            </button>
          </span>
        </div>
      )}
      <div className="relative w-full overflow-hidden rounded-[var(--radius-card)] border border-border bg-[#faf6f1]" style={{ aspectRatio: `${W} / ${H}` }}>
        {imageUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imageUrl} alt="Patient photo" className="absolute inset-0 size-full object-cover" draggable={false} />
        )}
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className={cn("absolute inset-0 size-full touch-none", !readOnly && "cursor-crosshair")}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerLeave={up}
        >
          {!imageUrl && <Diagram kind={diagram} />}
          {marks.map((m) => render(m))}
          {draft && render(draft, "draft")}
        </svg>
      </div>
    </div>
  );
}
