-- 029 · Razorpay payment links + webhook ledger (plan §8.2).
-- Staff create a link for an invoice balance (or an advance); the patient pays online; the signed
-- webhook (payment_link.paid) records a 'razorpay' payment exactly once (razorpay_events.event_id
-- and payment_links.status guard against replays). Money is never recorded optimistically.

create table public.payment_links (
  id              uuid primary key default app.uuid7(),
  business_id     uuid not null references public.businesses (id),
  branch_id       uuid not null references public.branches (id),
  patient_id      uuid not null references public.patients (id),
  invoice_id      uuid references public.invoices (id),
  rzp_link_id     text not null unique,
  reference_id    text not null unique,
  short_url       text not null,
  amount_paise    bigint not null check (amount_paise >= 100),
  status          text not null default 'created' check (status in ('created', 'paid', 'partially_paid', 'expired', 'cancelled')),
  payment_id      uuid references public.payments (id),
  created_by      uuid references public.staff_profiles (id),
  created_at      timestamptz not null default now(),
  paid_at         timestamptz
);
create index payment_links_invoice_idx on public.payment_links (invoice_id);
create index payment_links_patient_idx on public.payment_links (patient_id);
create index payment_links_branch_idx on public.payment_links (branch_id);
create index payment_links_business_idx on public.payment_links (business_id);
create index payment_links_payment_idx on public.payment_links (payment_id);
create index payment_links_created_by_idx on public.payment_links (created_by);
create trigger audit after insert or update or delete on public.payment_links for each row execute function app.audit_row();

create table public.razorpay_events (
  event_id      text primary key,
  event         text not null,
  payload       jsonb not null,
  received_at   timestamptz not null default now(),
  processed_at  timestamptz,
  result        text
);

revoke all on public.payment_links, public.razorpay_events from anon, authenticated;
grant select on public.payment_links to authenticated;
alter table public.payment_links enable row level security;
alter table public.razorpay_events enable row level security;  -- service role only
create policy payment_links_select on public.payment_links for select to authenticated
  using (((select app.has_perm('billing', 'view')) and branch_id in (select app.accessible_branch_ids()))
         or patient_id = (select app.patient_id()));

/** Staff side: store a link that the server just created at Razorpay. */
create or replace function public.register_payment_link(p_branch uuid, p_patient uuid, p_invoice uuid, p_amount_paise bigint,
  p_rzp_link_id text, p_reference_id text, p_short_url text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := app.billing_gate(p_branch, 'create');
  v_business uuid;
  v_id uuid;
begin
  select business_id into v_business from public.branches where id = p_branch;
  if not exists (select 1 from public.patients where id = p_patient and business_id = v_business) then
    raise exception 'Patient not found in this business';
  end if;
  if p_invoice is not null and not exists (
    select 1 from public.invoices where id = p_invoice and patient_id = p_patient and branch_id = p_branch and status <> 'void') then
    raise exception 'Invoice not found';
  end if;
  insert into public.payment_links (business_id, branch_id, patient_id, invoice_id, rzp_link_id, reference_id, short_url, amount_paise, created_by)
  values (v_business, p_branch, p_patient, p_invoice, p_rzp_link_id, p_reference_id, p_short_url, p_amount_paise, v_staff)
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.register_payment_link(uuid, uuid, uuid, bigint, text, text, text) from public, anon;
grant execute on function public.register_payment_link(uuid, uuid, uuid, bigint, text, text, text) to authenticated;

/**
 * Webhook side (service role only): apply a paid link. Idempotent — a link is applied once.
 * Pays the invoice up to its current balance; anything beyond (paid elsewhere meanwhile, or an
 * advance link) goes to the wallet. Online money is recorded even if the day is already closed.
 */
create or replace function public.apply_razorpay_link_payment(p_rzp_link_id text, p_rzp_payment_id text, p_amount_paise bigint, p_method text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_link public.payment_links;
  v_inv public.invoices;
  v_to_invoice bigint := 0;
  v_to_wallet bigint;
  v_pay uuid;
begin
  select * into v_link from public.payment_links where rzp_link_id = p_rzp_link_id for update;
  if v_link.id is null then return 'unknown link'; end if;
  if v_link.status = 'paid' then return 'already applied'; end if;
  if p_amount_paise is null or p_amount_paise <= 0 then return 'no amount'; end if;

  if v_link.invoice_id is not null then
    select * into v_inv from public.invoices where id = v_link.invoice_id for update;
    if v_inv.status <> 'void' then v_to_invoice := least(p_amount_paise, greatest(v_inv.balance_paise, 0)); end if;
  end if;
  v_to_wallet := p_amount_paise - v_to_invoice;

  insert into public.payments (business_id, branch_id, patient_id, invoice_id, receipt_number, amount_paise, received_at, notes)
  values (v_link.business_id, v_link.branch_id, v_link.patient_id, case when v_to_invoice > 0 then v_link.invoice_id end,
    app.next_document_number(v_link.branch_id, 'receipt', app.branch_date(v_link.branch_id, now())), p_amount_paise, now(),
    'Razorpay link ' || v_link.reference_id || case when v_to_wallet > 0 and v_to_invoice > 0 then ' (excess to wallet)' else '' end)
  returning id into v_pay;
  insert into public.payment_splits (payment_id, method, amount_paise, txn_ref, remarks)
  values (v_pay, 'razorpay', p_amount_paise, p_rzp_payment_id, nullif(p_method, ''));

  if v_to_invoice > 0 then
    update public.invoices set amount_paid_paise = amount_paid_paise + v_to_invoice,
      status = case when amount_paid_paise + v_to_invoice + credited_paise >= total_paise then 'paid' else 'partial' end
     where id = v_link.invoice_id;
  end if;
  if v_to_wallet > 0 then
    perform app.wallet_ensure(v_link.patient_id);
    insert into public.wallet_transactions (patient_id, kind, amount_paise, balance_after, payment_id, remarks)
    values (v_link.patient_id, 'topup', v_to_wallet, 0, v_pay, 'Online payment ' || p_rzp_payment_id);
  end if;

  update public.payment_links set status = 'paid', paid_at = now(), payment_id = v_pay where id = v_link.id;
  return 'applied';
end;
$$;
revoke all on function public.apply_razorpay_link_payment(text, text, bigint, text) from public, anon, authenticated;
grant execute on function public.apply_razorpay_link_payment(text, text, bigint, text) to service_role;
