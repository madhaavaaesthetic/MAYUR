import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { CalendarPlus, HeartPulse, Smartphone } from "lucide-react";
import { MadhaavLogo, PoweredByMayur } from "@/components/brand/madhaav";
import { PrintButton } from "@/app/(admin)/billing/invoice-actions";
import { BackLink } from "@/components/ui/back-link";
import { requirePermission } from "@/lib/auth/staff";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Sign-up poster" };

/** QR as plain SVG rects (no injected markup). */
function QrSvg({ text, className }: { text: string; className?: string }) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const quiet = 2;
  const cells: React.ReactNode[] = [];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(y, x)) cells.push(<rect key={`${x}-${y}`} x={x + quiet} y={y + quiet} width={1.02} height={1.02} />);
  return (
    <svg viewBox={`0 0 ${n + quiet * 2} ${n + quiet * 2}`} className={className} role="img" aria-label={`QR code for ${text}`} shapeRendering="crispEdges">
      <rect width="100%" height="100%" fill="#fff" />
      <g fill="#3a1d18">{cells}</g>
    </svg>
  );
}

/** A4 poster for reception: walk-ins scan, verify their mobile, fill details and book on their own phone. */
export default async function SignupPosterPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("settings", "view");
  const { id } = await params;
  if (!ctx.branches.some((b) => b.id === id)) notFound();
  const { data: branch } = await (await createClient()).from("branches").select("name, code").eq("id", id).maybeSingle();
  if (!branch) notFound();
  const h = await headers();
  const host = h.get("host") ?? "";
  const proto = host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https";
  const url = `${proto}://${host}/p/join?branch=${encodeURIComponent(branch.code)}`;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex items-center justify-between print:hidden">
        <BackLink href={`/settings/branches/${id}`}>{branch.name}</BackLink>
        <PrintButton />
      </div>
      <div className="theme-madhaav flex min-h-[1000px] flex-col items-center gap-6 rounded-[var(--radius-card)] border border-border bg-[#fbf7f3] px-10 py-12 text-center text-text shadow-[var(--shadow-card)] print:min-h-0 print:border-0 print:shadow-none">
        <MadhaavLogo className="w-72" priority />
        <h1 className="font-display text-5xl leading-tight text-primary">New here? Skip the form.</h1>
        <p className="max-w-lg text-lg text-text-muted">Scan with your phone camera to create your account, add your health details and book your visit at {branch.name}.</p>
        <div className="rounded-3xl bg-white p-5 shadow-[0_8px_30px_rgba(122,25,22,0.12)]">
          <QrSvg text={url} className="size-72" />
        </div>
        <ol className="grid w-full max-w-xl grid-cols-3 gap-4 text-sm">
          {[
            { icon: Smartphone, t: "Scan & verify your mobile" },
            { icon: HeartPulse, t: "Add your details & health history" },
            { icon: CalendarPlus, t: "Book your visit" },
          ].map((s, i) => (
            <li key={s.t} className="flex flex-col items-center gap-2">
              <span className="flex size-12 items-center justify-center rounded-full bg-primary text-white">
                <s.icon className="size-6" aria-hidden />
              </span>
              <span className="font-semibold">
                {i + 1}. {s.t}
              </span>
            </li>
          ))}
        </ol>
        <p className="font-mono text-xs text-text-muted">{url.replace(/^https?:\/\//, "")}</p>
        <p className="mt-auto text-sm text-text-muted">Already registered? Sign in with your mobile number on the same page. Need help? Ask our reception.</p>
        <PoweredByMayur />
      </div>
    </div>
  );
}
