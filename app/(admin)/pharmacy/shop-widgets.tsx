"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { FormMessage, Input, Select, Textarea } from "@/components/ui/form";
import { paiseToRupeesInput, rupeesToPaise } from "@/lib/money";
import { savePromo, saveShopItem, setOrderStatus, setPromoActive, uploadShopImage } from "./shop-actions";

function useRun() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; ok?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      setOk(null);
      const r = await fn();
      if (r.error) setError(r.error);
      else {
        setOk(r.ok ?? null);
        after?.();
        router.refresh();
      }
    });
  return { error, ok, pending, run };
}

export function ShopItemEditor({
  productId,
  initial,
  categories,
}: {
  productId: string;
  initial: { visible: boolean; title: string; category: string; description: string; sort: number; published: boolean };
  categories: string[];
}) {
  const [v, setV] = useState(initial);
  const [open, setOpen] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const { error, ok, pending, run } = useRun();
  if (!open)
    return (
      <span className="flex items-center gap-3">
        <button type="button" className="text-xs font-semibold text-peacock hover:underline" onClick={() => setOpen(true)}>
          {initial.published ? "Edit" : "Publish"}
        </button>
        {initial.published && (
          <button type="button" disabled={pending} className="text-xs text-text-muted hover:underline" onClick={() => run(() => saveShopItem(productId, { ...initial, visible: !initial.visible }))}>
            {initial.visible ? "Hide" : "Show"}
          </button>
        )}
      </span>
    );
  return (
    <div className="mt-2 flex w-full flex-col gap-2 rounded-[var(--radius-control)] border border-border bg-shell p-3">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-2 sm:grid-cols-[1fr_180px_80px]">
        <Input aria-label="Name in the shop" placeholder="Name in the shop (optional)" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} maxLength={120} />
        <Input aria-label="Category" placeholder="Category" list={`cats-${productId}`} value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} maxLength={60} />
        <Input aria-label="Order" inputMode="numeric" value={String(v.sort)} onChange={(e) => setV({ ...v, sort: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
        <datalist id={`cats-${productId}`}>
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </div>
      <Textarea aria-label="Description" rows={3} placeholder="What it is, who it suits, how to use" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} maxLength={2000} />
      <label className="flex items-center gap-2 text-xs">
        <input type="checkbox" checked={v.visible} onChange={(e) => setV({ ...v, visible: e.target.checked })} /> Visible to patients
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" className="text-xs" aria-label="Photo" />
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() => {
            const f = file.current?.files?.[0];
            if (!f) return;
            const fd = new FormData();
            fd.set("file", f);
            run(() => uploadShopImage(productId, fd));
          }}
        >
          Upload photo
        </Button>
        <span className="flex-1" />
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Close
        </Button>
        <Button type="button" size="sm" disabled={pending} onClick={() => run(() => saveShopItem(productId, v))}>
          Save
        </Button>
      </div>
    </div>
  );
}

type PromoValues = {
  code: string;
  description: string;
  kind: "percent" | "amount";
  value: string;
  minOrder: string;
  maxDiscount: string;
  startsOn: string;
  endsOn: string;
  usageLimit: string;
  perPatient: string;
};
export const EMPTY_PROMO: PromoValues = { code: "", description: "", kind: "percent", value: "", minOrder: "", maxDiscount: "", startsOn: "", endsOn: "", usageLimit: "", perPatient: "1" };

export function PromoForm({ id, initial }: { id: string | null; initial: PromoValues }) {
  const [v, setV] = useState(initial);
  const set = (p: Partial<PromoValues>) => setV((x) => ({ ...x, ...p }));
  const { error, ok, pending, run } = useRun();
  return (
    <div className="flex flex-col gap-2">
      {error && <FormMessage>{error}</FormMessage>}
      {ok && <FormMessage tone="success">{ok}</FormMessage>}
      <div className="grid gap-2 sm:grid-cols-4">
        <Input aria-label="Code" placeholder="CODE" value={v.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} maxLength={20} />
        <Select aria-label="Type" value={v.kind} onChange={(e) => set({ kind: e.target.value as "percent" | "amount" })}>
          <option value="percent">% off</option>
          <option value="amount">₹ off</option>
        </Select>
        <Input aria-label="Value" inputMode="decimal" placeholder={v.kind === "percent" ? "e.g. 10" : "₹ e.g. 100"} value={v.value} onChange={(e) => set({ value: e.target.value })} />
        <Input aria-label="Minimum order ₹" inputMode="decimal" placeholder="Min order ₹" value={v.minOrder} onChange={(e) => set({ minOrder: e.target.value })} />
        <Input aria-label="Maximum discount ₹" inputMode="decimal" placeholder="Max discount ₹" value={v.maxDiscount} onChange={(e) => set({ maxDiscount: e.target.value })} />
        <Input aria-label="From" type="date" value={v.startsOn} onChange={(e) => set({ startsOn: e.target.value })} />
        <Input aria-label="Until" type="date" value={v.endsOn} onChange={(e) => set({ endsOn: e.target.value })} />
        <Input aria-label="Total uses" inputMode="numeric" placeholder="Total uses (blank = no limit)" value={v.usageLimit} onChange={(e) => set({ usageLimit: e.target.value.replace(/\D/g, "") })} />
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_160px]">
        <Input aria-label="Description" placeholder="Description (staff only)" value={v.description} onChange={(e) => set({ description: e.target.value })} maxLength={200} />
        <Input aria-label="Uses per patient" inputMode="numeric" placeholder="Uses per patient" value={v.perPatient} onChange={(e) => set({ perPatient: e.target.value.replace(/\D/g, "") })} />
      </div>
      <Button
        type="button"
        size="sm"
        className="self-end"
        disabled={pending}
        onClick={() =>
          run(() =>
            savePromo(id, {
              code: v.code,
              description: v.description,
              kind: v.kind,
              value: v.kind === "percent" ? Number(v.value) : (rupeesToPaise(v.value) ?? 0) / 100,
              minOrderPaise: rupeesToPaise(v.minOrder || "0") ?? 0,
              maxDiscountPaise: v.maxDiscount ? (rupeesToPaise(v.maxDiscount) ?? null) : null,
              startsOn: v.startsOn || null,
              endsOn: v.endsOn || null,
              usageLimit: v.usageLimit ? Number(v.usageLimit) : null,
              perPatientLimit: Number(v.perPatient) || 1,
            }),
          )
        }
      >
        {id ? "Save" : "Add promo code"}
      </Button>
    </div>
  );
}

export const promoToValues = (p: { code: string; description: string | null; kind: string; value: number; min_order_paise: number; max_discount_paise: number | null; starts_on: string | null; ends_on: string | null; usage_limit: number | null; per_patient_limit: number }): PromoValues => ({
  code: p.code,
  description: p.description ?? "",
  kind: p.kind as "percent" | "amount",
  value: String(p.value),
  minOrder: p.min_order_paise ? paiseToRupeesInput(p.min_order_paise) : "",
  maxDiscount: p.max_discount_paise ? paiseToRupeesInput(p.max_discount_paise) : "",
  startsOn: p.starts_on ?? "",
  endsOn: p.ends_on ?? "",
  usageLimit: p.usage_limit ? String(p.usage_limit) : "",
  perPatient: String(p.per_patient_limit),
});

export function PromoToggle({ id, active }: { id: string; active: boolean }) {
  const { pending, run } = useRun();
  return (
    <button type="button" disabled={pending} onClick={() => run(() => setPromoActive(id, !active))} className="text-xs font-semibold text-peacock hover:underline">
      {active ? "Turn off" : "Turn on"}
    </button>
  );
}

export function OrderStaffActions({ id, status, payMode }: { id: string; status: string; payMode: string }) {
  const [reason, setReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const { error, pending, run } = useRun();
  const canReady = status === "paid" || (status === "placed" && payMode === "at_pickup");
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        {canReady && (
          <Button type="button" size="sm" disabled={pending} onClick={() => run(() => setOrderStatus(id, "ready", ""))}>
            Packed · mark ready
          </Button>
        )}
        {["placed", "paid", "ready"].includes(status) &&
          (cancelling ? (
            <>
              <Input aria-label="Reason" placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} className="h-8 w-48 text-xs" maxLength={300} />
              <Button type="button" size="sm" variant="destructive" disabled={pending || reason.trim().length < 3} onClick={() => run(() => setOrderStatus(id, "cancelled", reason))}>
                Cancel order
              </Button>
            </>
          ) : (
            <button type="button" className="text-xs text-text-muted hover:text-destructive" onClick={() => setCancelling(true)}>
              Cancel…
            </button>
          ))}
      </div>
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
