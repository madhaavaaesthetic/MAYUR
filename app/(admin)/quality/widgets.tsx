"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Star } from "lucide-react";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { advanceComplaint, completeAudit, markReviewRequested, recordFeedback, registerComplaint, reportIncident, saveReviewSettings, startAudit, updateIncident, updateObservation } from "./actions";

function useRun() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; id?: string }>, success?: string, after?: (id?: string) => void) =>
    start(async () => {
      setError(null);
      setOk(null);
      const res = await fn();
      if (res.error) return setError(res.error);
      if (success) setOk(success);
      after?.(res.id);
      router.refresh();
    });
  return { error, ok, pending, run, router };
}

type Opt = { id: string; name: string };

// ───────── Incidents ─────────

export const INCIDENT_KINDS = {
  reaction: "Unexpected reaction",
  medical_emergency: "Medical emergency",
  equipment_malfunction: "Equipment malfunction",
  infection_breach: "Infection-control breach",
  referral: "Referral to higher-level care",
  data_breach: "Data breach / privacy",
  other: "Other",
} as const;

export function IncidentForm({ branchId, patients, machines }: { branchId: string; patients: Opt[]; machines: Opt[] }) {
  const blank = { kind: "reaction", severity: "minor", occurredAt: "", patientId: "", equipmentId: "", description: "", immediateAction: "", doctorInformed: false };
  const [v, setV] = useState(blank);
  const { error, ok, pending, run } = useRun();
  const set = (p: Partial<typeof blank>) => setV((x) => ({ ...x, ...p }));
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Type" htmlFor="in-k">
          <Select id="in-k" value={v.kind} onChange={(e) => set({ kind: e.target.value })}>
            {Object.entries(INCIDENT_KINDS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Severity" htmlFor="in-s">
          <Select id="in-s" value={v.severity} onChange={(e) => set({ severity: e.target.value })}>
            <option value="minor">Minor</option>
            <option value="moderate">Moderate</option>
            <option value="severe">Severe (management alerted)</option>
          </Select>
        </Field>
        <Field label="When" htmlFor="in-t" hint="Leave empty for now.">
          <Input id="in-t" type="datetime-local" value={v.occurredAt} onChange={(e) => set({ occurredAt: e.target.value })} />
        </Field>
        <Field label="Patient (if any)" htmlFor="in-p">
          <Select id="in-p" value={v.patientId} onChange={(e) => set({ patientId: e.target.value })}>
            <option value="">—</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Machine (if any)" htmlFor="in-e">
          <Select id="in-e" value={v.equipmentId} onChange={(e) => set({ equipmentId: e.target.value })}>
            <option value="">—</option>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" checked={v.doctorInformed} onChange={(e) => set({ doctorInformed: e.target.checked })} /> Doctor informed
        </label>
      </div>
      <Field label="What happened" htmlFor="in-d" required>
        <Textarea id="in-d" rows={3} value={v.description} onChange={(e) => set({ description: e.target.value })} maxLength={2000} />
      </Field>
      <Field label="Immediate action taken" htmlFor="in-a" required>
        <Input id="in-a" value={v.immediateAction} onChange={(e) => set({ immediateAction: e.target.value })} maxLength={1000} />
      </Field>
      <Button
        type="button"
        size="sm"
        className="self-end"
        disabled={pending}
        onClick={() => run(() => reportIncident({ ...v, branchId, patientId: v.patientId || null, equipmentId: v.equipmentId || null }), "Incident recorded; the Center Head (and doctors for clinical incidents) are notified.", () => setV(blank))}
      >
        Record incident
      </Button>
    </div>
  );
}

export function IncidentActions({ id, status, canReview, canClose }: { id: string; status: string; canReview: boolean; canClose: boolean }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const { error, pending, run } = useRun();
  if (status === "closed") return null;
  return (
    <div className="mt-2 flex flex-col gap-2 rounded-[var(--radius-control)] bg-shell p-3">
      {error && <p className="text-xs text-destructive">{error}</p>}
      {canReview && (
        <div className="flex gap-2">
          <Input className="h-9" placeholder="Clinical review" value={a} onChange={(e) => setA(e.target.value)} />
          <button type="button" disabled={pending || !a.trim()} className={buttonClass("secondary", "sm")} onClick={() => run(() => updateIncident(id, "review", a, ""), undefined, () => setA(""))}>
            Save review
          </button>
        </div>
      )}
      {canClose && (
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
          <Input className="h-9" placeholder="Root cause" value={b} onChange={(e) => setB(e.target.value)} />
          <Input className="h-9" placeholder="Preventive action" value={a} onChange={(e) => setA(e.target.value)} />
          <button type="button" disabled={pending || !a.trim() || !b.trim()} className={buttonClass("primary", "sm")} onClick={() => run(() => updateIncident(id, "close", b, a))}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}

// ───────── Complaints ─────────

export const COMPLAINT_STEPS = [
  { key: "manager_informed", label: "Registered & manager informed" },
  { key: "clinical_review", label: "Clinical review" },
  { key: "investigating", label: "Investigation" },
  { key: "resolved", label: "Resolution" },
  { key: "communicated", label: "Patient communication" },
  { key: "closed", label: "Closed" },
] as const;

export function ComplaintForm({ branchId, patients }: { branchId: string; patients: Opt[] }) {
  const blank = { patientId: "", name: "", phone: "", channel: "in_person", category: "service", isClinical: false, description: "" };
  const [v, setV] = useState(blank);
  const { error, ok, pending, run } = useRun();
  const set = (p: Partial<typeof blank>) => setV((x) => ({ ...x, ...p }));
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Patient" htmlFor="cp-p">
          <Select id="cp-p" value={v.patientId} onChange={(e) => set({ patientId: e.target.value, name: patients.find((p) => p.id === e.target.value)?.name ?? v.name })}>
            <option value="">Not a registered patient</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Complainant" htmlFor="cp-n" required>
          <Input id="cp-n" value={v.name} onChange={(e) => set({ name: e.target.value })} maxLength={120} />
        </Field>
        <Field label="Phone" htmlFor="cp-ph">
          <Input id="cp-ph" value={v.phone} onChange={(e) => set({ phone: e.target.value })} maxLength={20} />
        </Field>
        <Field label="Received by" htmlFor="cp-ch">
          <Select id="cp-ch" value={v.channel} onChange={(e) => set({ channel: e.target.value })}>
            <option value="in_person">In person</option>
            <option value="phone">Phone</option>
            <option value="email">Email</option>
            <option value="online">Online / review site</option>
            <option value="other">Other</option>
          </Select>
        </Field>
        <Field label="Category" htmlFor="cp-c">
          <Select id="cp-c" value={v.category} onChange={(e) => set({ category: e.target.value, isClinical: e.target.value === "clinical" || v.isClinical })}>
            <option value="service">Service</option>
            <option value="clinical">Clinical / treatment result</option>
            <option value="billing">Billing</option>
            <option value="staff">Staff behaviour</option>
            <option value="facility">Facility / hygiene</option>
            <option value="other">Other</option>
          </Select>
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm">
          <input type="checkbox" checked={v.isClinical || v.category === "clinical"} disabled={v.category === "clinical"} onChange={(e) => set({ isClinical: e.target.checked })} /> Needs a doctor&apos;s review
        </label>
      </div>
      <Field label="Complaint" htmlFor="cp-d" required hint="Write it in the patient's words. Don't promise outcomes — clinical complaints go to a doctor.">
        <Textarea id="cp-d" rows={3} value={v.description} onChange={(e) => set({ description: e.target.value })} maxLength={2000} />
      </Field>
      <Button type="button" size="sm" className="self-end" disabled={pending} onClick={() => run(() => registerComplaint({ ...v, branchId, patientId: v.patientId || null }), "Complaint registered; the Center Head is informed.", () => setV(blank))}>
        Register complaint
      </Button>
    </div>
  );
}

export function ComplaintNext({ id, status, isClinical, hasReview, canClinical, canManage, canCommunicate }: { id: string; status: string; isClinical: boolean; hasReview: boolean; canClinical: boolean; canManage: boolean; canCommunicate: boolean }) {
  const [text, setText] = useState("");
  const { error, pending, run } = useRun();
  let step: { key: string; label: string; allowed: boolean } | null = null;
  if (status === "manager_informed" && isClinical && !hasReview) step = { key: "clinical_review", label: "Clinical review (doctor)", allowed: canClinical };
  else if (status === "manager_informed" || status === "clinical_review") step = { key: "investigation", label: "Investigation", allowed: canManage };
  else if (status === "investigating") step = { key: "resolution", label: "Resolution", allowed: canManage };
  else if (status === "resolved") step = { key: "communication", label: "How it was communicated to the patient", allowed: canCommunicate };
  else if (status === "communicated") step = { key: "close", label: "Close", allowed: canManage };
  if (!step) return null;
  if (!step.allowed) return <p className="mt-2 text-xs text-text-muted">Next: {step.label}</p>;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {step.key !== "close" && <Input className="h-9 min-w-64 flex-1" placeholder={step.label} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} />}
      <button type="button" disabled={pending || (step.key !== "close" && !text.trim())} className={buttonClass("secondary", "sm")} onClick={() => run(() => advanceComplaint(id, step!.key, text), undefined, () => setText(""))}>
        {step.key === "close" ? "Close complaint" : `Save ${step.label.toLowerCase()}`}
      </button>
      {error && <span className="w-full text-xs text-destructive">{error}</span>}
    </div>
  );
}

// ───────── Feedback ─────────

function Stars({ value, onChange, label }: { value: number | null; onChange: (n: number) => void; label: string }) {
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span>{label}</span>
      <span className="flex gap-0.5" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={value === n} onClick={() => onChange(n)} aria-label={`${n} of 5`}>
            <Star className={cn("size-5", value && n <= value ? "fill-gold text-gold" : "text-border-strong")} aria-hidden />
          </button>
        ))}
      </span>
    </div>
  );
}

/** High score → ask for a Google review (link to share / show on screen), then mark it asked. */
export function ReviewPrompt({ feedbackId, url, patientName }: { feedbackId: string; url: string; patientName?: string }) {
  const [copied, setCopied] = useState(false);
  const { error, ok, pending, run } = useRun();
  if (ok) return <FormMessage tone="success">{ok}</FormMessage>;
  return (
    <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-status-completed/40 bg-status-completed-tint p-3 text-sm">
      {error && <FormMessage>{error}</FormMessage>}
      <p>
        <Star className="mr-1 inline size-4 fill-current text-gold" aria-hidden />
        Great score{patientName ? ` from ${patientName}` : ""}. Ask them to share it as a Google review.
      </p>
      <div className="flex flex-wrap gap-2">
        <a href={url} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "sm")}>
          Open review page
        </a>
        <button
          type="button"
          className={buttonClass("secondary", "sm")}
          onClick={() => navigator.clipboard?.writeText(url).then(() => setCopied(true), () => setCopied(false))}
        >
          {copied ? "Link copied" : "Copy link"}
        </button>
        <Button type="button" size="sm" disabled={pending} onClick={() => run(() => markReviewRequested(feedbackId), "Noted: review requested.")}>
          I asked for a review
        </Button>
      </div>
    </div>
  );
}

export function ReviewSettingsForm({ branchId, url, minRating }: { branchId: string; url: string; minRating: number }) {
  const [u, setU] = useState(url);
  const [m, setM] = useState(minRating);
  const { error, ok, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-3 sm:grid-cols-[1fr_160px]">
        <Field label="Google review link for this branch" htmlFor="rv-u" hint="From Google Business Profile → Ask for reviews → copy link.">
          <Input id="rv-u" value={u} onChange={(e) => setU(e.target.value)} placeholder="https://g.page/r/…/review" maxLength={400} />
        </Field>
        <Field label="Ask when overall is" htmlFor="rv-m">
          <Select id="rv-m" value={m} onChange={(e) => setM(Number(e.target.value))}>
            <option value={5}>5 stars</option>
            <option value={4}>4 stars or more</option>
            <option value={3}>3 stars or more</option>
          </Select>
        </Field>
      </div>
      <Button type="button" size="sm" className="self-end" disabled={pending} onClick={() => run(() => saveReviewSettings(branchId, u, m), "Saved.")}>
        Save
      </Button>
    </div>
  );
}

export function FeedbackForm({ branchId, patientId, appointmentId, review }: { branchId: string; patientId: string; appointmentId: string | null; review?: { url: string | null; minRating: number } }) {
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const [v, setV] = useState<{ rating: number | null; staff: number | null; hygiene: number | null; wait: number | null; recommend: boolean | null; comments: string }>({ rating: null, staff: null, hygiene: null, wait: null, recommend: null, comments: "" });
  const { error, ok, pending, run } = useRun();
  if (asked && review?.url) return <ReviewPrompt feedbackId={asked} url={review.url} />;
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={buttonClass("secondary", "sm")}>
        Record patient feedback
      </button>
    );
  return (
    <div className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-border bg-shell p-3">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <Stars label="Overall" value={v.rating} onChange={(n) => setV((x) => ({ ...x, rating: n }))} />
      <Stars label="Staff courtesy" value={v.staff} onChange={(n) => setV((x) => ({ ...x, staff: n }))} />
      <Stars label="Cleanliness" value={v.hygiene} onChange={(n) => setV((x) => ({ ...x, hygiene: n }))} />
      <Stars label="Waiting time" value={v.wait} onChange={(n) => setV((x) => ({ ...x, wait: n }))} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={v.recommend === true} onChange={(e) => setV((x) => ({ ...x, recommend: e.target.checked }))} /> Would recommend us
      </label>
      <Textarea rows={2} placeholder="Comments" value={v.comments} onChange={(e) => setV((x) => ({ ...x, comments: e.target.value }))} maxLength={1000} />
      <Button
        type="button"
        size="sm"
        className="self-end"
        disabled={pending || !v.rating}
        onClick={() =>
          run(
            () => recordFeedback({ branchId, patientId, appointmentId, rating: v.rating!, staffRating: v.staff, hygieneRating: v.hygiene, waitRating: v.wait, wouldRecommend: v.recommend, comments: v.comments }),
            "Thank you — feedback saved.",
            (id) => {
              setOpen(false);
              if (id && review?.url && (v.rating ?? 0) >= review.minRating) setAsked(id);
            },
          )
        }
      >
        Save feedback
      </Button>
    </div>
  );
}

// ───────── Audits ─────────

export function StartAuditButton({ branchId, templateId, label }: { branchId: string; templateId: string; label: string }) {
  const { error, pending, run, router } = useRun();
  return (
    <span className="flex flex-col items-end gap-1">
      <button type="button" disabled={pending} className={buttonClass("secondary", "sm")} onClick={() => run(() => startAudit(branchId, templateId), undefined, (id) => id && router.push(`/quality/audits/${id}`))}>
        {label}
      </button>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </span>
  );
}

type AuditRow = { area: string; question: string; result: string | null; note: string | null };
export function AuditRunner({ auditId, initial }: { auditId: string; initial: AuditRow[] }) {
  const [rows, setRows] = useState(initial);
  const { error, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-3">
      {error && <FormMessage>{error}</FormMessage>}
      <ol className="flex flex-col divide-y divide-border">
        {rows.map((r, i) => (
          <li key={i} className="py-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <p className="min-w-0 flex-1 text-sm">
                <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">{r.area}</span>
                <span className="block">{r.question}</span>
              </p>
              <span className="flex gap-1">
                {(["pass", "fail", "na"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setRows((x) => x.map((y, j) => (j === i ? { ...y, result: k } : y)))}
                    className={cn("rounded-full px-3 py-1 text-xs font-semibold", r.result === k ? (k === "fail" ? "bg-destructive text-white" : k === "pass" ? "bg-status-completed text-white" : "bg-peacock text-white") : "bg-surface-sunken text-text-muted")}
                  >
                    {k === "pass" ? "Compliant" : k === "fail" ? "Non-compliant" : "N/A"}
                  </button>
                ))}
              </span>
            </div>
            {r.result === "fail" && (
              <Input className="mt-2 h-9" placeholder="Observation: what is not compliant?" value={r.note ?? ""} onChange={(e) => setRows((x) => x.map((y, j) => (j === i ? { ...y, note: e.target.value } : y)))} />
            )}
          </li>
        ))}
      </ol>
      <Button type="button" className="self-end" disabled={pending || rows.some((r) => !r.result)} onClick={() => run(() => completeAudit(auditId, rows))}>
        {pending ? "Saving…" : "Complete audit"}
      </Button>
    </div>
  );
}

export function ObservationActions({ id, status, isMine, canManage, staff }: { id: string; status: string; isMine: boolean; canManage: boolean; staff: Opt[] }) {
  const [v, setV] = useState({ responsibleId: "", action: "", target: "", note: "" });
  const { error, pending, run } = useRun();
  const btn = (label: string, step: string, disabled = false) => (
    <button type="button" disabled={pending || disabled} className={buttonClass("secondary", "sm")} onClick={() => run(() => updateObservation(id, step, v))}>
      {label}
    </button>
  );
  return (
    <div className="mt-2 flex flex-col gap-2">
      {(status === "open" || status === "assigned") && canManage && (
        <div className="grid gap-2 sm:grid-cols-[1fr_2fr_auto_auto]">
          <Select aria-label="Responsible" className="h-9" value={v.responsibleId} onChange={(e) => setV((x) => ({ ...x, responsibleId: e.target.value }))}>
            <option value="">Responsible…</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Input className="h-9" placeholder="Corrective action" value={v.action} onChange={(e) => setV((x) => ({ ...x, action: e.target.value }))} />
          <Input className="h-9" type="date" aria-label="Target date" value={v.target} onChange={(e) => setV((x) => ({ ...x, target: e.target.value }))} />
          {btn(status === "open" ? "Assign" : "Reassign", "assign", !v.responsibleId || !v.action.trim() || !v.target)}
        </div>
      )}
      {status === "assigned" && (isMine || canManage) && (
        <div className="flex gap-2">
          <Input className="h-9" placeholder="What was done" value={v.note} onChange={(e) => setV((x) => ({ ...x, note: e.target.value }))} />
          {btn("Mark done", "done", !v.note.trim())}
        </div>
      )}
      {status === "done" && canManage && <div>{btn("Verify completion", "verify")}</div>}
      {status === "verified" && canManage && <div>{btn("Close observation", "close")}</div>}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
