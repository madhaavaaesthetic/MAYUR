"use client";

import { useMemo, useState, useTransition } from "react";
import { useSubmitKey } from "@/components/use-submit-key";
import { useRouter } from "next/navigation";
import { Plus, Stethoscope, X } from "lucide-react";
import Link from "@/components/ui/link";
import { Button, buttonClass, iconButtonClass } from "@/components/ui/button";
import { Field, FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { SlotPicker, formatSlotTime, type SlotValue } from "../../slot-picker";
import { orderProcedure } from "./actions";

export type OrderService = { id: string; name: string; category: string; minutes: number; recipe: { productId: string; qty: number }[] };
export type OrderPerformer = { id: string; name: string; role: string };
export type OrderProduct = { id: string; name: string; unit: string | null; onHand: number };

const ROLE_LABEL: Record<string, string> = { technician: "Technician", therapist: "Therapist", doctor: "Doctor" };

/** Doctor prescribes a procedure: treatment, technician, date and time, and the products to use. */
export function ProcedureOrder({
  consultAppointmentId,
  patientId,
  branchId,
  today,
  services,
  performers,
  products,
  canManual,
  consultOnly = false,
}: {
  consultAppointmentId: string;
  patientId: string;
  branchId: string;
  today: string;
  services: OrderService[];
  performers: OrderPerformer[];
  products: OrderProduct[];
  canManual: boolean;
  /** The saved consultation says "Consultation only": a procedure needs the treatment steps first. */
  consultOnly?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [serviceId, setServiceId] = useState("");
  const [staffId, setStaffId] = useState(performers.find((p) => p.role === "technician")?.id ?? performers[0]?.id ?? "");
  const [slot, setSlot] = useState<SlotValue>(null);
  const [lines, setLines] = useState<{ productId: string; qty: string }[]>([]);
  const [instructions, setInstructions] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ when: string; who: string; consents: string[] } | null>(null);
  const [pending, start] = useTransition();
  const submitKey = useSubmitKey();

  const service = services.find((s) => s.id === serviceId) ?? null;
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const groups = useMemo(() => {
    const m = new Map<string, OrderService[]>();
    for (const s of services) m.set(s.category, [...(m.get(s.category) ?? []), s]);
    return [...m.entries()];
  }, [services]);

  function pickService(id: string) {
    setServiceId(id);
    setSlot(null);
    const s = services.find((x) => x.id === id);
    // The clinic's usual products for this treatment; the doctor adjusts them.
    setLines((s?.recipe ?? []).filter((r) => byId.has(r.productId)).map((r) => ({ productId: r.productId, qty: String(r.qty) })));
  }

  function submit() {
    setError(null);
    if (!service) return setError("Choose the treatment.");
    if (!staffId) return setError("Choose who will do it.");
    if (!slot) return setError("Pick a date and time.");
    const chosen = lines.filter((l) => l.productId && Number(l.qty) > 0);
    start(async () => {
      const res = await orderProcedure({
        consultAppointmentId,
        serviceId: service.id,
        date: slot.date,
        startMinutes: slot.start,
        manual: slot.manual,
        staffId,
        products: chosen.map((l) => ({ productId: l.productId, qty: Number(l.qty) })),
        instructions,
        submitKey: submitKey.get(),
      });
      if (!res.appointmentId) return setError(res.error ?? "Couldn't prescribe the procedure.");
      submitKey.renew();
      if (res.error) setError(res.error);
      setDone({ when: `${slot.date} ${formatSlotTime(slot.start)}`, who: performers.find((p) => p.id === staffId)?.name ?? "", consents: res.consents ?? [] });
      setOpen(false);
      setServiceId("");
      setSlot(null);
      setLines([]);
      setInstructions("");
      router.refresh();
    });
  }

  if (!open) {
    return (
      <div className="flex flex-col gap-2">
        <div>
          <button
            type="button"
            onClick={() => (setOpen(true), setDone(null), setError(null))}
            className={buttonClass("primary", "sm")}
            disabled={consultOnly}
            aria-describedby={consultOnly ? "po-consult-only" : undefined}
          >
            <Stethoscope className="size-3.5" aria-hidden /> Prescribe procedure
          </button>
        </div>
        {consultOnly && (
          <p id="po-consult-only" className="text-xs text-text-muted">
            This consultation is saved as &ldquo;Consultation only&rdquo;. To prescribe a procedure, set the outcome to &ldquo;Treatment recommended&rdquo;, confirm the treatment steps (options, risks, suitability) and save.
          </p>
        )}
        {error && <FormMessage>{error}</FormMessage>}
        {done && (
          <div className="rounded-[var(--radius-control)] border border-status-completed/40 bg-status-completed-tint px-3 py-2 text-sm text-text">
            Booked with {done.who} for {done.when}. They have the task and the products to use.
            {done.consents.length > 0 ? (
              <>
                {" "}
                Consent sent to the patient&apos;s portal: {done.consents.join(", ")}.{" "}
                <Link href={`/patients/${patientId}?tab=consents`} className="font-semibold underline">
                  Sign it with the patient now
                </Link>
              </>
            ) : (
              " No consent form is pending for this treatment."
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 rounded-[var(--radius-control)] border border-border bg-shell p-4">
      {error && <FormMessage>{error}</FormMessage>}
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Treatment" htmlFor="po-svc">
          <Select id="po-svc" value={serviceId} onChange={(e) => pickService(e.target.value)}>
            <option value="">Choose…</option>
            {groups.map(([cat, list]) => (
              <optgroup key={cat} label={cat}>
                {list.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.minutes} min)
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </Field>
        <Field label="Done by" htmlFor="po-who" hint="Staff at this clinic">
          <Select id="po-who" value={staffId} onChange={(e) => (setStaffId(e.target.value), setSlot(null))}>
            {performers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {ROLE_LABEL[p.role] ?? p.role}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {service && staffId && (
        <SlotPicker branchId={branchId} from={today} days={14} durationMinutes={service.minutes} staffId={staffId} roomId={null} value={slot} onChange={setSlot} canManual={canManual} />
      )}

      {service && (
        <div>
          <p className="mb-1 text-sm font-medium text-text">Products to use</p>
          <p className="mb-2 text-xs text-text-muted">Filled from the clinic&apos;s usual products for this treatment. The technician sees these and records what was actually used.</p>
          <ul className="flex flex-col gap-2">
            {lines.map((l, i) => {
              const p = byId.get(l.productId);
              return (
                <li key={i} className="flex items-center gap-2">
                  <Select
                    aria-label="Product"
                    value={l.productId}
                    onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, productId: e.target.value } : x)))}
                    className="flex-1"
                  >
                    <option value="">Choose a product…</option>
                    {products.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} · {o.onHand} {o.unit ?? ""} in stock
                      </option>
                    ))}
                  </Select>
                  <Input
                    aria-label="Quantity"
                    type="number"
                    min={0}
                    step="any"
                    value={l.qty}
                    onChange={(e) => setLines((ls) => ls.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))}
                    className="w-24"
                  />
                  <span className="w-12 text-xs text-text-muted">{p?.unit ?? ""}</span>
                  <button type="button" className={iconButtonClass("danger")} aria-label="Remove product" onClick={() => setLines((ls) => ls.filter((_, j) => j !== i))}>
                    <X className="size-4" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
          {lines.some((l) => {
            const p = byId.get(l.productId);
            return p && Number(l.qty) > p.onHand;
          }) && <p className="mt-1 text-xs text-status-no-show">Some products are short at this clinic. Ask the pharmacy for a transfer before the date.</p>}
          <button type="button" className={buttonClass("ghost", "sm", "mt-2")} onClick={() => setLines((ls) => [...ls, { productId: "", qty: "1" }])}>
            <Plus className="size-3.5" aria-hidden /> Add product
          </button>
        </div>
      )}

      <Field label="Instructions for the technician" htmlFor="po-ins">
        <Textarea id="po-ins" value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={2000} placeholder="Area, settings, number of passes…" />
      </Field>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button type="button" size="sm" onClick={submit} pending={pending}>
          {pending ? "Booking…" : "Book & send to technician"}
        </Button>
      </div>
    </div>
  );
}
