"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isPatientClaims } from "@/lib/auth/portal";
import { createPaymentLink, razorpayConfigured, RazorpayError } from "@/lib/integrations/razorpay";
import { createClient } from "@/lib/supabase/server";

export async function portalSignOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/p/login");
}

/**
 * Patient pays one of their own bills online. Returns Razorpay's hosted checkout URL (reusing an
 * open link for the same balance). Nothing is marked paid here — only Razorpay's signed webhook does that.
 */
export async function payBill(invoiceId: string): Promise<{ url?: string; error?: string }> {
  const id = z.string().uuid().safeParse(invoiceId);
  if (!id.success) return { error: "Bill not found." };
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims || !isPatientClaims(claims.claims)) return { error: "Please sign in again." };
  if (!razorpayConfigured()) return { error: "Online payment is coming soon. Please pay at the clinic for now." };

  // RLS: a patient can only read their own, non-void invoices.
  const { data: inv } = await supabase.from("invoices").select("id, number, balance_paise, status, patient_id").eq("id", id.data).maybeSingle();
  if (!inv || inv.status === "void" || inv.status === "paid" || inv.balance_paise < 100) return { error: "This bill has nothing to pay online." };

  const { data: existing } = await supabase.rpc("portal_open_payment_link", { p_invoice: inv.id });
  if (existing) return { url: existing };

  const { data: patient } = await supabase.from("patients").select("full_name, phone, email, code").eq("id", inv.patient_id).single();
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
  try {
    const link = await createPaymentLink({
      amountPaise: inv.balance_paise,
      referenceId: `${inv.number}-P${Date.now().toString(36)}`,
      description: `Invoice ${inv.number} · Madhaav Aesthetic`,
      customer: { name: patient?.full_name ?? "Patient", contact: patient?.phone, email: patient?.email },
      notes: { invoice_id: inv.id, patient_code: patient?.code ?? "", source: "portal" },
      expireBySeconds: Math.floor(Date.now() / 1000) + 24 * 3600,
      callbackUrl: `${origin}/p?paid=${inv.id}`,
    });
    const { error } = await supabase.rpc("portal_register_payment_link", {
      p_invoice: inv.id,
      p_amount_paise: inv.balance_paise,
      p_rzp_link_id: link.id,
      p_reference_id: link.reference_id,
      p_short_url: link.short_url,
    });
    if (error) return { error: "Couldn't start the payment. Please try again." };
    return { url: link.short_url };
  } catch (e) {
    return { error: e instanceof RazorpayError ? e.message : "Couldn't start the payment. Please try again." };
  }
}
