import { paiseToRupeesInput } from "@/lib/money";

/** Promo form values, shared by the server list and the client form (kept out of the "use client" file). */
export type PromoValues = {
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
