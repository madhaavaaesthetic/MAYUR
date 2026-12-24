"use client";

import { useState, useTransition } from "react";
import { useSubmitKey } from "@/components/use-submit-key";
import { CheckCircle2, MessageSquareText, ShieldCheck, UserRound } from "lucide-react";
import Link from "@/components/ui/link";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FormMessage, Input, Select } from "@/components/ui/form";
import { QrSvg } from "@/components/qr-svg";
import { cn } from "@/lib/utils";
import { registerWalkIn, sendWalkInOtp, verifyWalkInOtp, type WalkInPatient } from "./actions";

type Doctor = { id: string; name: string; waiting: number };
type Service = { id: string; name: string; category: string };
type Health = { text: string; none: boolean };
type Done = { appointmentId: string; patient: { id: string; code: string; name: string }; joinUrl: string; verified: boolean; doctor: string | null; warning?: string };

const HEALTH = [
  ["conditions", "Medical conditions", "e.g. diabetes, thyroid, BP"],
  ["allergies", "Allergies", "medicines, foods, latex…"],
  ["medications", "Current medicines", "name and dose"],
] as const;
type HealthKey = (typeof HEALTH)[number][0];

export function WalkInForm({
  branch,
  doctors,
  services,
  defaultServiceId,
  otpLength,
  canBill,
  performers = [],
}: {
  branch: { id: string; name: string };
  doctors: Doctor[];
  /** Technicians, therapists and doctors, for a walk-in who only wants a procedure. */
  performers?: Doctor[];
  services: Service[];
  defaultServiceId: string | null;
  otpLength: number;
  canBill: boolean;
}) {
  const [pending, start] = useTransition();
  const submitKey = useSubmitKey();
  const [error, setError] = useState<string | null>(null);
  // Step 1: mobile
  const [phone, setPhone] = useState("");
  const [requestId, setRequestId] = useState<string | null>(null);
  const [masked, setMasked] = useState("");
  const [code, setCode] = useState("");
  const [verified, setVerified] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [skipReason, setSkipReason] = useState("");
  const [existing, setExisting] = useState<WalkInPatient | null>(null);
  // Step 2: details
  const [name, setName] = useState("");
  const [gender, setGender] = useState("");
  const [dob, setDob] = useState("");
  const [health, setHealth] = useState<Record<HealthKey, Health>>({ conditions: { text: "", none: false }, allergies: { text: "", none: false }, medications: { text: "", none: false } });
  const [pregnancy, setPregnancy] = useState("");
  const [doctorId, setDoctorId] = useState(doctors[0]?.id ?? "");
  const [serviceId, setServiceId] = useState(defaultServiceId ?? "");
  // Consultation with a doctor (default), or a procedure only: no consultation, straight to the person doing it.
  const [visit, setVisit] = useState<"consultation" | "procedure">("consultation");
  const [performerId, setPerformerId] = useState(performers[0]?.id ?? "");
  const [procedureId, setProcedureId] = useState("");
  const procedureServices = services.filter((s) => s.category !== "Consultation");
  const [complaint, setComplaint] = useState("");
  const [done, setDone] = useState<Done | null>(null);

  const mobileReady = verified || (skipping && skipReason.trim().length >= 3);
  const askHistory = !existing?.historyOnFile;
  const effectiveGender = existing?.gender ?? gender;

  const reset = () => {
    setPhone("");
    setRequestId(null);
    setCode("");
    setVerified(false);
    setSkipping(false);
    setSkipReason("");
    setExisting(null);
    setName("");
    setGender("");
    setDob("");
    setHealth({ conditions: { text: "", none: false }, allergies: { text: "", none: false }, medications: { text: "", none: false } });
    setPregnancy("");
    setComplaint("");
    setServiceId(defaultServiceId ?? "");
    setError(null);
    setDone(null);
  };

  const send = () =>
    start(async () => {
      setError(null);
      const res = await sendWalkInOtp(branch.id, phone);
      if (res.error) return setError(res.error);
      setRequestId(res.requestId ?? null);
      setMasked(res.masked ?? "");
      setExisting(res.patient ?? null);
      setCode("");
    });

  const verify = () =>
    start(async () => {
      setError(null);
      const res = await verifyWalkInOtp(requestId!, code);
      if (res.error) {
        setError(res.error);
        if (res.expired) setRequestId(null);
        return;
      }
      setVerified(true);
    });

  const problem = (() => {
    if (!mobileReady) return "Verify the mobile first.";
    if (!existing && name.trim().length < 2) return "Enter the patient's name.";
    if (!existing && !gender) return "Choose the gender.";
    if (askHistory) {
      for (const [key, label] of HEALTH) {
        const h = health[key];
        if (!h.text.trim() && !h.none) return `${label}: write them or tick "None".`;
      }
      if (effectiveGender === "female" && !pregnancy) return "Ask about pregnancy / breast-feeding.";
    }
    if (visit === "procedure") {
      if (!performerId) return "Choose who will do the procedure.";
      if (!procedureId) return "Choose the procedure.";
      return null;
    }
    if (!doctorId && doctors.length) return "Choose the doctor.";
    return null;
  })();

  const submit = () =>
    start(async () => {
      setError(null);
      const res = await registerWalkIn({
        branchId: branch.id,
        phone,
        otpRequestId: verified ? requestId : null,
        skipReason: verified ? null : skipReason.trim(),
        name: name.trim(),
        gender: (gender || null) as "female" | "male" | "other" | "undisclosed" | null,
        dateOfBirth: dob || null,
        conditions: health.conditions.none ? null : health.conditions.text.trim() || null,
        allergies: health.allergies.none ? null : health.allergies.text.trim() || null,
        medications: health.medications.none ? null : health.medications.text.trim() || null,
        pregnancy: (pregnancy || null) as "no" | "pregnant" | "breastfeeding" | null,
        doctorId: (visit === "procedure" ? performerId : doctorId) || null,
        serviceId: (visit === "procedure" ? procedureId : serviceId) || null,
        complaint: complaint.trim(),
        visit,
        submitKey: submitKey.get(),
      });
      if (!res.appointmentId) return setError(res.error ?? "Couldn't register the walk-in.");
      submitKey.renew(); // "Next walk-in" is a new registration, not a repeat of this one
      setDone({
        appointmentId: res.appointmentId,
        patient: res.patient!,
        joinUrl: res.joinUrl!,
        verified: !!res.verified,
        doctor: visit === "procedure" ? (performers.find((d) => d.id === performerId)?.name ?? null) : (doctors.find((d) => d.id === doctorId)?.name ?? null),
        warning: res.error,
      });
    });

  if (done) {
    return (
      <div className="flex flex-col gap-4">
        <Card className="flex flex-col items-center gap-3 p-6 text-center">
          <CheckCircle2 className="size-10 text-status-completed" aria-hidden />
          <h2 className="font-display text-2xl">
            {done.patient.name} <span className="font-mono text-sm text-text-muted">{done.patient.code}</span>
          </h2>
          <p className="text-sm text-text-muted">
            Checked in{done.doctor ? ` and sent to ${done.doctor}` : " and every doctor at the clinic was told"}. {done.verified ? "Mobile verified." : "Mobile not verified."}
          </p>
          {done.warning && <FormMessage>{done.warning}</FormMessage>}
          <div className="flex flex-wrap justify-center gap-2">
            <Link href={`/appointments/${done.appointmentId}`} className={buttonClass("primary", "sm")}>
              Open the visit
            </Link>
            {canBill && (
              <Link href={`/billing/new?appointment=${done.appointmentId}`} className={buttonClass("secondary", "sm")}>
                {visit === "procedure" ? "Bill the procedure" : "Take consultation fee"}
              </Link>
            )}
            <button type="button" onClick={reset} className={buttonClass("secondary", "sm")}>
              Next walk-in
            </button>
          </div>
        </Card>
        <Card className="flex flex-col items-center gap-3 p-6 text-center">
          <p className="font-semibold">Ask the patient to scan this with their phone</p>
          <p className="max-w-sm text-sm text-text-muted">It opens their account. They sign in with the same mobile number, then see their visit, consent forms, prescriptions and bills.</p>
          <div className="rounded-2xl border border-border bg-white p-3">
            <QrSvg text={done.joinUrl} className="size-56" />
          </div>
          <p className="font-mono text-xs text-text-muted">{done.joinUrl.replace(/^https?:\/\//, "")}</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {error && <FormMessage>{error}</FormMessage>}

      {/* 1. Mobile */}
      <Card className="flex flex-col gap-3 p-5">
        <h2 className="flex items-center gap-2 font-semibold">
          <span className="grid size-6 place-items-center rounded-full bg-peacock text-xs font-bold text-white">1</span> Mobile number
          {verified && (
            <span className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-status-completed">
              <ShieldCheck className="size-4" aria-hidden /> Verified
            </span>
          )}
        </h2>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Patient's mobile" htmlFor="wi-phone" className="min-w-48 flex-1">
            <Input
              id="wi-phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={phone}
              onChange={(e) => (setPhone(e.target.value), setRequestId(null), setVerified(false), setExisting(null))}
              disabled={verified}
              placeholder="98765 43210"
              autoFocus
            />
          </Field>
          {!verified && (
            <Button type="button" variant={requestId ? "secondary" : "primary"} pending={pending && !requestId} disabled={phone.replace(/\D/g, "").length < 10} onClick={send}>
              <MessageSquareText className="size-4" aria-hidden /> {requestId ? "Send again" : "Send code"}
            </Button>
          )}
        </div>
        {existing && (
          <p className="flex items-center gap-2 rounded-[var(--radius-control)] bg-primary-tint px-3 py-2 text-sm">
            <UserRound className="size-4 text-peacock" aria-hidden /> Already registered: <strong>{existing.name}</strong> <span className="font-mono text-xs">{existing.code}</span>
          </p>
        )}
        {requestId && !verified && (
          <div className="flex flex-wrap items-end gap-2">
            <Field label={`Code sent to ${masked}`} htmlFor="wi-code" hint="Ask the patient to read out the code from the SMS." className="min-w-48 flex-1">
              <Input id="wi-code" inputMode="numeric" autoComplete="one-time-code" maxLength={otpLength} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
            </Field>
            <Button type="button" pending={pending} disabled={code.length !== otpLength} onClick={verify}>
              Verify
            </Button>
          </div>
        )}
        {!verified && (
          <div>
            <label className="flex items-center gap-2 text-sm text-text-muted">
              <input type="checkbox" checked={skipping} onChange={(e) => setSkipping(e.target.checked)} /> Can&apos;t verify now (no phone with them, SMS not arriving)
            </label>
            {skipping && (
              <Input className="mt-2" placeholder="Why? e.g. phone not with patient" value={skipReason} onChange={(e) => setSkipReason(e.target.value)} maxLength={200} aria-label="Why the mobile can't be verified" />
            )}
          </div>
        )}
      </Card>

      {/* 2. Details */}
      <Card className={cn("flex flex-col gap-4 p-5", !mobileReady && "pointer-events-none opacity-50")} aria-disabled={!mobileReady}>
        <h2 className="flex items-center gap-2 font-semibold">
          <span className="grid size-6 place-items-center rounded-full bg-peacock text-xs font-bold text-white">2</span> {existing ? existing.name : "Patient"}
        </h2>
        {!existing && (
          <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <Field label="Full name" htmlFor="wi-name" required>
              <Input id="wi-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="off" />
            </Field>
            <Field label="Gender" htmlFor="wi-gender" required>
              <Select id="wi-gender" value={gender} onChange={(e) => setGender(e.target.value)}>
                <option value="">Choose…</option>
                <option value="female">Female</option>
                <option value="male">Male</option>
                <option value="other">Other</option>
                <option value="undisclosed">Prefer not to say</option>
              </Select>
            </Field>
            <Field label="Date of birth" htmlFor="wi-dob">
              <Input id="wi-dob" type="date" value={dob} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setDob(e.target.value)} />
            </Field>
          </div>
        )}
        {askHistory ? (
          <div className="flex flex-col gap-2">
            <p className="text-[13px] font-semibold">Health (needed before the doctor sees them)</p>
            {HEALTH.map(([key, label, hint]) => (
              <div key={key} className="grid items-center gap-2 sm:grid-cols-[150px_1fr_auto]">
                <span className="text-sm">{label}</span>
                <Input
                  aria-label={label}
                  placeholder={hint}
                  value={health[key].text}
                  disabled={health[key].none}
                  onChange={(e) => setHealth((h) => ({ ...h, [key]: { ...h[key], text: e.target.value } }))}
                  maxLength={1000}
                />
                <label className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" checked={health[key].none} onChange={(e) => setHealth((h) => ({ ...h, [key]: { text: e.target.checked ? "" : h[key].text, none: e.target.checked } }))} /> None
                </label>
              </div>
            ))}
            {effectiveGender === "female" && (
              <div className="grid items-center gap-2 sm:grid-cols-[150px_1fr]">
                <span className="text-sm">Pregnancy</span>
                <Select aria-label="Pregnancy or breast-feeding" value={pregnancy} onChange={(e) => setPregnancy(e.target.value)}>
                  <option value="">Choose…</option>
                  <option value="no">Not pregnant or breast-feeding</option>
                  <option value="pregnant">Pregnant</option>
                  <option value="breastfeeding">Breast-feeding</option>
                </Select>
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-text-muted">Medical history is on file; the doctor reviews it in the consultation.</p>
        )}
        <div role="radiogroup" aria-label="Here for" className="flex flex-wrap gap-2">
          {(
            [
              ["consultation", "Consultation with a doctor"],
              ["procedure", "Procedure only"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={visit === k}
              onClick={() => setVisit(k)}
              disabled={k === "procedure" && (!performers.length || !procedureServices.length)}
              className={buttonClass(visit === k ? "primary" : "secondary", "sm")}
            >
              {label}
            </button>
          ))}
        </div>
        {visit === "procedure" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Done by" htmlFor="wi-perf" required hint="Gets the task with the usual products. Sorted by fewest waiting.">
              <Select id="wi-perf" value={performerId} onChange={(e) => setPerformerId(e.target.value)}>
                {performers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.waiting ? ` · ${d.waiting} waiting` : " · free"}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Procedure" htmlFor="wi-proc" required hint="Any consent form for it goes to the patient's portal to sign first.">
              <Select id="wi-proc" value={procedureId} onChange={(e) => setProcedureId(e.target.value)}>
                <option value="">Choose…</option>
                {[...new Set(procedureServices.map((s) => s.category))].map((c) => (
                  <optgroup key={c} label={c}>
                    {procedureServices
                      .filter((s) => s.category === c)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Doctor" htmlFor="wi-doc" required hint={doctors.length ? "Sorted by fewest patients waiting." : "No doctor works at this clinic: all doctors are told."}>
              <Select id="wi-doc" value={doctorId} onChange={(e) => setDoctorId(e.target.value)} disabled={!doctors.length}>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                    {d.waiting ? ` · ${d.waiting} waiting` : " · free"}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Visit for" htmlFor="wi-svc">
              <Select id="wi-svc" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
                {[...new Set(services.map((s) => s.category))].map((c) => (
                  <optgroup key={c} label={c}>
                    {services
                      .filter((s) => s.category === c)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </Select>
            </Field>
          </div>
        )}
        <Field label="Concern (optional)" htmlFor="wi-why">
          <Input id="wi-why" value={complaint} onChange={(e) => setComplaint(e.target.value)} maxLength={500} placeholder="e.g. hair fall for 3 months" />
        </Field>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {problem && mobileReady && <span className="text-sm text-text-muted">{problem}</span>}
          <Button type="button" pending={pending} disabled={!!problem} onClick={submit}>
            {visit === "procedure" ? "Check in & send for the procedure" : "Check in & send to doctor"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
