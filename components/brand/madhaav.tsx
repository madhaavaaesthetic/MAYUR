import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * Patients deal with Madhaav Aesthetic; MAYUR is the clinic's own software. Every patient-facing document
 * carries the clinic's letterhead and colours, and MAYUR appears only as a quiet "powered by" at the end.
 */

export const CLINIC_TAGLINE = "Timeless Beauty, Expertly Delivered.";

export function MadhaavLogo({ className, priority }: { className?: string; priority?: boolean }) {
  return <Image src="/brand/madhaav-logo.png" alt="Madhaav Aesthetic" width={900} height={459} priority={priority} className={cn("h-auto", className)} />;
}

/** Letterhead block: logo, legal name, branch, address, contact, GSTIN. */
export function MadhaavLetterhead({
  legalName,
  branchName,
  address,
  contact,
  gstin,
}: {
  legalName: string;
  branchName?: string | null;
  address?: string | null;
  contact?: string | null;
  gstin?: string | null;
}) {
  return (
    <div>
      <MadhaavLogo className="mb-2 w-44" />
      <p className="font-semibold text-text">{legalName}</p>
      {branchName && <p className="text-sm text-text-muted">{branchName}</p>}
      {address && <p className="max-w-sm text-xs text-text-muted">{address}</p>}
      {contact && <p className="text-xs text-text-muted">{contact}</p>}
      {gstin && <p className="mt-1 font-mono text-xs text-text">GSTIN {gstin}</p>}
    </div>
  );
}

/** Document footer: the clinic's thank-you, and MAYUR's small credit. */
export function DocumentFooter({ note, className }: { note?: React.ReactNode; className?: string }) {
  return (
    <footer className={cn("mt-8 border-t border-border pt-4", className)}>
      {note && <div className="mb-3 text-[11px] leading-relaxed text-text-muted">{note}</div>}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="text-xs text-text-muted">
          Thank you for choosing <span className="font-semibold text-primary">Madhaav Aesthetic</span>
          <span className="block italic">{CLINIC_TAGLINE}</span>
        </p>
        <PoweredByMayur />
      </div>
    </footer>
  );
}

export function PoweredByMayur({ className }: { className?: string }) {
  return (
    <p className={cn("flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em] text-text-muted", className)}>
      Powered by
      <Image src="/brand/mayur-logo-sm.png" alt="MAYUR" width={240} height={115} className="h-5 w-auto" />
    </p>
  );
}
