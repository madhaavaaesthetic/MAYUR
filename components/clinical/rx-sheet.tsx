import { DocumentFooter, MadhaavLetterhead } from "@/components/brand/madhaav";
import type { RxItem } from "@/lib/clinical";
import { ageFrom, formatDate, formatPhone } from "@/lib/utils";

type Address = { line1?: string | null; locality?: string | null; city?: string | null; state?: string | null; postal_code?: string | null };

export type RxSheetData = {
  createdAt: string;
  items: RxItem[];
  notes: string | null;
  branch: { name: string; address: Address | null; phone: string | null; email: string | null };
  business: string;
  doctor: { full_name: string; specialization: string | null; registration_no: string | null } | null;
  patient: { full_name: string; code: string; gender: string | null; date_of_birth: string | null; phone: string | null };
  /** Known allergies from the declared medical history ("None" when declared none); omitted when unknown. */
  allergies?: string | null;
  diagnosis: string[];
  advice: string | null;
  followUpDate: string | null;
};

/** Printable prescription on the clinic letterhead (used by staff print and the patient portal). */
export function RxSheet({ d }: { d: RxSheetData }) {
  const addr = [d.branch.address?.line1, d.branch.address?.locality, d.branch.address?.city, d.branch.address?.state, d.branch.address?.postal_code].filter(Boolean).join(", ");
  const age = ageFrom(d.patient.date_of_birth);
  return (
    <div className="theme-madhaav bg-white text-[13px] text-text">
      <header className="flex items-start justify-between gap-6 border-b-2 border-primary/70 pb-4">
        <MadhaavLetterhead
          legalName={d.business}
          branchName={d.branch.name}
          address={addr}
          contact={[d.branch.phone ? formatPhone(d.branch.phone) : null, d.branch.email].filter(Boolean).join(" · ")}
        />
        {d.doctor && (
          <div className="text-right">
            <p className="font-display text-lg text-primary">{d.doctor.full_name}</p>
            {d.doctor.specialization && <p className="text-xs text-text-muted">{d.doctor.specialization}</p>}
            {d.doctor.registration_no && <p className="text-xs text-text-muted">Reg. no. {d.doctor.registration_no}</p>}
          </div>
        )}
      </header>

      <section className="flex flex-wrap justify-between gap-3 border-b border-border py-3">
        <p>
          <span className="font-semibold">{d.patient.full_name}</span>
          {age !== null ? ` · ${age} y` : ""}
          {d.patient.gender ? ` · ${d.patient.gender}` : ""}
          <span className="ml-2 font-mono text-xs text-text-muted">{d.patient.code}</span>
        </p>
        <p className="text-text-muted">Date: {formatDate(d.createdAt)}</p>
        {d.allergies && (
          <p className="w-full">
            <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Allergies: </span>
            <span className={d.allergies === "None" ? "" : "font-semibold text-destructive"}>{d.allergies}</span>
          </p>
        )}
      </section>

      {d.diagnosis.length > 0 && (
        <p className="py-3">
          <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Diagnosis: </span>
          {d.diagnosis.join(", ")}
        </p>
      )}

      <p className="mt-2 font-display text-3xl text-primary">℞</p>
      <ol className="mt-1 flex flex-col gap-2">
        {d.items.map((i, n) => (
          <li key={n} className="flex gap-3 border-b border-border/60 pb-2">
            <span className="w-5 text-text-muted">{n + 1}.</span>
            <span className="flex-1">
              <span className="font-semibold">
                {i.drug}
                {i.strength ? ` ${i.strength}` : ""}
              </span>
              {i.route ? <span className="text-text-muted"> · {i.route}</span> : null}
              <span className="block text-text-muted">
                {[i.dose, i.frequency, i.duration && `for ${i.duration}`].filter(Boolean).join(" · ")}
                {i.instructions ? ` — ${i.instructions}` : ""}
              </span>
            </span>
          </li>
        ))}
      </ol>

      {d.notes && <p className="mt-4 whitespace-pre-line">{d.notes}</p>}
      {d.advice && (
        <p className="mt-3 whitespace-pre-line">
          <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Advice: </span>
          {d.advice}
        </p>
      )}
      {d.followUpDate && (
        <p className="mt-3 font-semibold">
          Follow-up on {formatDate(d.followUpDate)}
        </p>
      )}

      <div className="mt-12 flex justify-end">
        <div className="w-56 border-t border-text pt-1 text-center text-xs text-text-muted">{d.doctor ? d.doctor.full_name : "Doctor"} (signature)</div>
      </div>
      <DocumentFooter note="Take medicines only as prescribed. If you notice any reaction, stop and call the clinic. This prescription is valid for the treatment above only." />
    </div>
  );
}
