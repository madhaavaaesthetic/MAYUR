import Link from "@/components/ui/link";
import { AlertTriangle } from "lucide-react";
import type { MedicalHistory } from "@/config/sop";
import { formatDate } from "@/lib/utils";

/** Read-only medical history declaration (Receptionist SOP 3.4) for the patient record and the consultation. */
export function MedicalHistoryCard({
  patientId,
  history,
  declaredAt,
  reviewedAt,
  canEdit,
  compact = false,
}: {
  patientId: string;
  history: MedicalHistory | null;
  declaredAt: string | null;
  reviewedAt: string | null;
  canEdit: boolean;
  compact?: boolean;
}) {
  if (!declaredAt)
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-card)] border border-status-no-show/40 bg-status-no-show-tint px-4 py-3 text-sm text-status-no-show">
        <AlertTriangle className="size-4 shrink-0" aria-hidden />
        <span className="flex-1">Medical history not declared. The patient can&apos;t be checked in or consulted until reception records conditions, allergies and current medications.</span>
        {canEdit && (
          <Link href={`/patients/${patientId}/edit`} className="font-semibold underline">
            Record it now
          </Link>
        )}
      </div>
    );
  const row = (label: string, value: string | null) => (
    <div>
      <dt className="text-xs text-text-muted">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap text-sm text-text">{value || "None"}</dd>
    </div>
  );
  const stale = Date.now() - new Date(declaredAt).getTime() > 365 * 24 * 3600 * 1000;
  return (
    <div className="rounded-[var(--radius-card)] border border-border bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold text-text">Medical history</p>
        <p className="text-xs text-text-muted">
          Declared {formatDate(declaredAt)}
          {reviewedAt ? ` · reviewed by doctor ${formatDate(reviewedAt)}` : " · not yet reviewed by a doctor"}
          {stale ? " · over a year old: re-confirm with the patient" : ""}
          {canEdit && (
            <>
              {" · "}
              <Link href={`/patients/${patientId}/edit`} className="font-semibold text-peacock hover:underline">
                Update
              </Link>
            </>
          )}
        </p>
      </div>
      {history?.allergies && (
        <p className="mb-3 flex items-center gap-2 rounded-[var(--radius-control)] bg-status-no-show-tint px-3 py-2 text-sm font-semibold text-status-no-show">
          <AlertTriangle className="size-4" aria-hidden /> Allergies: {history.allergies}
        </p>
      )}
      <dl className={compact ? "grid gap-3 sm:grid-cols-2" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-4"}>
        {row("Conditions", history?.conditions ?? null)}
        {row("Current medications", history?.medications ?? null)}
        {!history?.allergies && row("Allergies", null)}
        {history?.pregnancy && history.pregnancy !== "no" && row("Pregnancy", history.pregnancy === "pregnant" ? "Pregnant" : "Breast-feeding")}
        {history?.notes && row("Other history", history.notes)}
      </dl>
    </div>
  );
}
