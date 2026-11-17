-- 030 · Patients pay their own bills from the portal (Razorpay payment link → hosted checkout).
-- The server creates the link at Razorpay, then records it here through a function that only lets a
-- signed-in patient register a link for THEIR OWN open invoice, for exactly its balance. The payment
-- itself is still recorded only by the signed webhook (apply_razorpay_link_payment).
-- Invoices join the Realtime publication so the portal and billing screens refresh when it lands.

/** Open link for this invoice+amount that can be reused instead of creating another (portal double clicks). */
create or replace function public.portal_open_payment_link(p_invoice uuid)
returns text language sql stable security definer set search_path = '' as $$
  select l.short_url
  from public.payment_links l
  join public.invoices i on i.id = l.invoice_id
  where l.invoice_id = p_invoice
    and i.patient_id = app.patient_id()
    and l.status = 'created'
    and l.amount_paise = i.balance_paise
    and l.created_by is null
    and l.created_at > now() - interval '20 hours'
  order by l.created_at desc
  limit 1
$$;

create or replace function public.portal_register_payment_link(p_invoice uuid, p_amount_paise bigint, p_rzp_link_id text, p_reference_id text, p_short_url text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_patient uuid := app.patient_id();
  v_inv public.invoices;
  v_id uuid;
begin
  if v_patient is null then raise exception 'Sign in to pay' using errcode = '42501'; end if;
  select * into v_inv from public.invoices where id = p_invoice;
  if v_inv.id is null or v_inv.patient_id <> v_patient or v_inv.status in ('void', 'paid') then
    raise exception 'This bill can''t be paid online' using errcode = '23514';
  end if;
  if p_amount_paise <> v_inv.balance_paise then raise exception 'Amount doesn''t match the balance due' using errcode = '23514'; end if;
  insert into public.payment_links (business_id, branch_id, patient_id, invoice_id, rzp_link_id, reference_id, short_url, amount_paise)
  values (v_inv.business_id, v_inv.branch_id, v_patient, p_invoice, p_rzp_link_id, p_reference_id, p_short_url, p_amount_paise)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.portal_open_payment_link(uuid), public.portal_register_payment_link(uuid, bigint, text, text, text) from public, anon;
grant execute on function public.portal_open_payment_link(uuid), public.portal_register_payment_link(uuid, bigint, text, text, text) to authenticated;

alter publication supabase_realtime add table public.invoices;
