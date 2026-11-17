-- 028 · Credit notes (PRD §6.10) + portal bills.
-- A credit note (BAM/C/26-27/0001) reduces an invoice's value, reversing GST in proportion
-- (split computed by lib/gst.ts creditNoteSplit; re-checked here). Settlement: it first clears any
-- balance still due; whatever the patient had already paid beyond the new value is refunded to
-- their wallet (cash/online refunds come with Razorpay). invoices.credited_paise tracks the total.

alter table public.invoices add column credited_paise bigint not null default 0;
alter table public.invoices alter column balance_paise set expression as (total_paise - amount_paid_paise - credited_paise);
alter table public.invoices add constraint invoices_credit_check check (credited_paise between 0 and total_paise and amount_paid_paise + credited_paise <= total_paise);

create table public.credit_notes (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  branch_id        uuid not null references public.branches (id),
  patient_id       uuid not null references public.patients (id),
  invoice_id       uuid not null references public.invoices (id),
  number           text not null unique,
  note_date        date not null,
  reason           text not null check (length(trim(reason)) > 0),
  taxable_paise    bigint not null check (taxable_paise >= 0),
  cgst_paise       bigint not null check (cgst_paise >= 0),
  sgst_paise       bigint not null check (sgst_paise >= 0),
  igst_paise       bigint not null check (igst_paise >= 0),
  round_off_paise  integer not null default 0 check (round_off_paise between -50 and 50),
  amount_paise     bigint not null check (amount_paise > 0),
  to_due_paise     bigint not null check (to_due_paise >= 0),
  to_wallet_paise  bigint not null check (to_wallet_paise >= 0),
  created_by       uuid references public.staff_profiles (id),
  created_at       timestamptz not null default now(),
  check (amount_paise = taxable_paise + cgst_paise + sgst_paise + igst_paise + round_off_paise),
  check (cgst_paise = sgst_paise),
  check (amount_paise = to_due_paise + to_wallet_paise)
);
create index credit_notes_invoice_idx on public.credit_notes (invoice_id);
create index credit_notes_branch_date_idx on public.credit_notes (branch_id, note_date);
create index credit_notes_patient_idx on public.credit_notes (patient_id);
create index credit_notes_business_idx on public.credit_notes (business_id);
create index credit_notes_created_by_idx on public.credit_notes (created_by);
create trigger audit after insert or update or delete on public.credit_notes for each row execute function app.audit_row();

revoke all on public.credit_notes from anon, authenticated;
grant select on public.credit_notes to authenticated;
alter table public.credit_notes enable row level security;
create policy credit_notes_select on public.credit_notes for select to authenticated
  using (((select app.has_perm('billing', 'view')) and branch_id in (select app.accessible_branch_ids()))
         or patient_id = (select app.patient_id()));

/**
 * p_split: { amount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, round_off_paise } from lib/gst.ts.
 * Needs billing.refund. Returns the credit note id.
 */
create or replace function public.create_credit_note(p_invoice uuid, p_split jsonb, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.invoices;
  v_staff uuid;
  v_amount bigint := (p_split->>'amount_paise')::bigint;
  v_prev record;
  v_due bigint;
  v_wallet bigint;
  v_date date;
  v_id uuid;
begin
  select * into v_inv from public.invoices where id = p_invoice for update;
  if v_inv.id is null then raise exception 'Invoice not found'; end if;
  v_staff := app.billing_gate(v_inv.branch_id, 'refund');
  if v_inv.status = 'void' then raise exception 'This invoice is void' using errcode = '23514'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason' using errcode = '23514'; end if;
  v_date := app.branch_date(v_inv.branch_id, now());
  if app.day_closed(v_inv.branch_id, v_date) and not app.is_super_admin() then
    raise exception 'Today is closed; ask a super admin' using errcode = '23514';
  end if;
  if v_amount is null or v_amount <= 0 then raise exception 'Credit amount must be more than zero' using errcode = '23514'; end if;
  if v_amount > v_inv.total_paise - v_inv.credited_paise then
    raise exception 'Credit is more than what''s left on the invoice' using errcode = '23514';
  end if;

  -- Cumulative credits may never reverse more tax/taxable value than the invoice carried.
  select coalesce(sum(taxable_paise), 0) t, coalesce(sum(cgst_paise), 0) c, coalesce(sum(igst_paise), 0) i
    into v_prev from public.credit_notes where invoice_id = p_invoice;
  if v_prev.t + (p_split->>'taxable_paise')::bigint > v_inv.taxable_paise
     or v_prev.c + (p_split->>'cgst_paise')::bigint > v_inv.cgst_paise
     or v_prev.i + (p_split->>'igst_paise')::bigint > v_inv.igst_paise then
    raise exception 'Credit note tax is more than the invoice''s' using errcode = '23514';
  end if;

  v_due := least(v_amount, v_inv.balance_paise);
  v_wallet := v_amount - v_due;

  insert into public.credit_notes (business_id, branch_id, patient_id, invoice_id, number, note_date, reason,
    taxable_paise, cgst_paise, sgst_paise, igst_paise, round_off_paise, amount_paise, to_due_paise, to_wallet_paise, created_by)
  values (v_inv.business_id, v_inv.branch_id, v_inv.patient_id, p_invoice,
    app.next_document_number(v_inv.branch_id, 'credit_note', v_date), v_date, trim(p_reason),
    (p_split->>'taxable_paise')::bigint, (p_split->>'cgst_paise')::bigint, (p_split->>'sgst_paise')::bigint,
    (p_split->>'igst_paise')::bigint, coalesce((p_split->>'round_off_paise')::integer, 0), v_amount, v_due, v_wallet, v_staff)
  returning id into v_id;

  -- Money already paid beyond the new value moves from the invoice to the wallet.
  update public.invoices set credited_paise = credited_paise + v_amount, amount_paid_paise = amount_paid_paise - v_wallet,
    status = case when total_paise - (amount_paid_paise - v_wallet) - (credited_paise + v_amount) <= 0 then 'paid'
                  when amount_paid_paise - v_wallet > 0 then 'partial' else 'unpaid' end
   where id = p_invoice;

  if v_wallet > 0 then
    perform app.wallet_ensure(v_inv.patient_id);
    insert into public.wallet_transactions (patient_id, kind, amount_paise, balance_after, invoice_id, remarks, created_by)
    values (v_inv.patient_id, 'refund', v_wallet, 0, p_invoice, 'Credit note: ' || trim(p_reason), v_staff);
  end if;
  return v_id;
end;
$$;
revoke all on function public.create_credit_note(uuid, jsonb, text) from public, anon;
grant execute on function public.create_credit_note(uuid, jsonb, text) to authenticated;

-- Payments/void must respect credits now that balance = total − paid − credited.
create or replace function public.record_payment(p_branch uuid, p_patient uuid, p_invoice uuid, p_splits jsonb,
  p_received_at timestamptz default now(), p_notes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := app.billing_gate(p_branch, 'create');
  v_business uuid;
  v_inv public.invoices;
  v_total bigint := 0;
  v_wallet bigint := 0;
  v_split jsonb;
  v_id uuid;
begin
  select business_id into v_business from public.branches where id = p_branch;
  if not exists (select 1 from public.patients where id = p_patient and business_id = v_business) then
    raise exception 'Patient not found in this business';
  end if;
  if jsonb_typeof(p_splits) <> 'array' or jsonb_array_length(p_splits) = 0 then
    raise exception 'Add at least one payment method' using errcode = '23514';
  end if;
  for v_split in select * from jsonb_array_elements(p_splits) loop
    if (v_split->>'amount_paise')::bigint <= 0 then raise exception 'Amounts must be more than zero' using errcode = '23514'; end if;
    v_total := v_total + (v_split->>'amount_paise')::bigint;
    if v_split->>'method' = 'wallet' then v_wallet := v_wallet + (v_split->>'amount_paise')::bigint; end if;
  end loop;
  if p_received_at > now() + interval '5 minutes' then raise exception 'Payment time can''t be in the future' using errcode = '23514'; end if;
  if app.day_closed(p_branch, app.branch_date(p_branch, p_received_at)) and not app.is_super_admin() then
    raise exception 'That day is closed; ask a super admin' using errcode = '23514';
  end if;

  if p_invoice is not null then
    select * into v_inv from public.invoices where id = p_invoice for update;
    if v_inv.id is null or v_inv.patient_id <> p_patient or v_inv.branch_id <> p_branch then
      raise exception 'Invoice not found for this patient and branch';
    end if;
    if v_inv.status = 'void' then raise exception 'This invoice is void' using errcode = '23514'; end if;
    if v_total > v_inv.balance_paise then
      raise exception 'Payment is more than the balance due' using errcode = '23514';
    end if;
  elsif v_wallet > 0 then
    raise exception 'Wallet can only pay against an invoice' using errcode = '23514';
  end if;

  insert into public.payments (business_id, branch_id, patient_id, invoice_id, receipt_number, amount_paise, received_at, received_by, notes)
  values (v_business, p_branch, p_patient, p_invoice, app.next_document_number(p_branch, 'receipt', app.branch_date(p_branch, p_received_at)),
    v_total, p_received_at, v_staff, nullif(trim(p_notes), ''))
  returning id into v_id;

  insert into public.payment_splits (payment_id, method, amount_paise, txn_ref, remarks)
  select v_id, x->>'method', (x->>'amount_paise')::bigint, nullif(trim(x->>'txn_ref'), ''), nullif(trim(x->>'remarks'), '')
  from jsonb_array_elements(p_splits) x;

  perform app.wallet_ensure(p_patient);
  if p_invoice is null then
    insert into public.wallet_transactions (patient_id, kind, amount_paise, balance_after, payment_id, remarks, created_by)
    values (p_patient, 'topup', v_total, 0, v_id, nullif(trim(p_notes), ''), v_staff);
  else
    if v_wallet > 0 then
      if coalesce((select balance_paise from public.wallets where patient_id = p_patient for update), 0) < v_wallet then
        raise exception 'Not enough wallet balance' using errcode = '23514';
      end if;
      insert into public.wallet_transactions (patient_id, kind, amount_paise, balance_after, payment_id, invoice_id, created_by)
      values (p_patient, 'payment', -v_wallet, 0, v_id, p_invoice, v_staff);
    end if;
    update public.invoices set amount_paid_paise = amount_paid_paise + v_total,
      status = case when amount_paid_paise + v_total + credited_paise >= total_paise then 'paid' else 'partial' end
     where id = p_invoice;
  end if;
  return v_id;
end;
$$;

create or replace function public.reverse_payment(p_payment uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_pay public.payments;
  v_staff uuid;
  v_wallet bigint;
begin
  select * into v_pay from public.payments where id = p_payment for update;
  if v_pay.id is null then raise exception 'Payment not found'; end if;
  v_staff := app.billing_gate(v_pay.branch_id, 'approve');
  if v_pay.status = 'reversed' then raise exception 'Already reversed' using errcode = '23514'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason' using errcode = '23514'; end if;
  if app.day_closed(v_pay.branch_id, app.branch_date(v_pay.branch_id, v_pay.received_at)) and not app.is_super_admin() then
    raise exception 'That day is closed; ask a super admin' using errcode = '23514';
  end if;

  update public.payments set status = 'reversed', reversed_at = now(), reversed_by = v_staff, reversal_reason = trim(p_reason) where id = p_payment;

  if v_pay.invoice_id is null then
    if coalesce((select balance_paise from public.wallets where patient_id = v_pay.patient_id for update), 0) < v_pay.amount_paise then
      raise exception 'This advance has already been spent from the wallet' using errcode = '23514';
    end if;
    insert into public.wallet_transactions (patient_id, kind, amount_paise, balance_after, payment_id, remarks, created_by)
    values (v_pay.patient_id, 'reversal', -v_pay.amount_paise, 0, p_payment, trim(p_reason), v_staff);
  else
    if (select amount_paid_paise from public.invoices where id = v_pay.invoice_id) < v_pay.amount_paise then
      raise exception 'Part of this payment was already refunded by a credit note' using errcode = '23514';
    end if;
    select coalesce(sum(amount_paise), 0) into v_wallet from public.payment_splits where payment_id = p_payment and method = 'wallet';
    if v_wallet > 0 then
      insert into public.wallet_transactions (patient_id, kind, amount_paise, balance_after, payment_id, invoice_id, remarks, created_by)
      values (v_pay.patient_id, 'reversal', v_wallet, 0, p_payment, v_pay.invoice_id, trim(p_reason), v_staff);
    end if;
    update public.invoices set amount_paid_paise = amount_paid_paise - v_pay.amount_paise,
      status = case when amount_paid_paise - v_pay.amount_paise + credited_paise >= total_paise then 'paid'
                    when amount_paid_paise - v_pay.amount_paise = 0 then 'unpaid' else 'partial' end
     where id = v_pay.invoice_id;
  end if;
end;
$$;

create or replace function public.void_invoice(p_invoice uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.invoices;
  v_staff uuid;
begin
  select * into v_inv from public.invoices where id = p_invoice for update;
  if v_inv.id is null then raise exception 'Invoice not found'; end if;
  v_staff := app.billing_gate(v_inv.branch_id, 'approve');
  if v_inv.status = 'void' then raise exception 'Already void' using errcode = '23514'; end if;
  if v_inv.amount_paid_paise > 0 then raise exception 'Reverse its payments first' using errcode = '23514'; end if;
  if v_inv.credited_paise > 0 then raise exception 'It has credit notes; it can''t be voided' using errcode = '23514'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason' using errcode = '23514'; end if;
  if app.day_closed(v_inv.branch_id, v_inv.invoice_date) and not app.is_super_admin() then
    raise exception 'That day is closed; ask a super admin' using errcode = '23514';
  end if;
  update public.invoices set status = 'void', void_reason = trim(p_reason), voided_at = now(), voided_by = v_staff where id = p_invoice;
end;
$$;

-- Portal: bills, payments and wallet alongside visits.
create or replace function public.portal_my_record()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_patient uuid := app.patient_id();
begin
  if v_patient is null then
    return null;
  end if;

  return jsonb_build_object(
    'patient', (
      select jsonb_build_object(
        'code', p.code, 'full_name', p.full_name, 'phone', p.phone, 'email', p.email, 'gender', p.gender,
        'date_of_birth', p.date_of_birth, 'registered_branch', b.name, 'business', bz.name)
      from public.patients p
      join public.branches b on b.id = p.registered_branch_id
      join public.businesses bz on bz.id = p.business_id
      where p.id = v_patient
    ),
    'appointments', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', a.id, 'ref', a.ref, 'starts_at', a.starts_at, 'ends_at', a.ends_at, 'status', a.status, 'type', a.type,
          'branch', b.name, 'timezone', b.timezone, 'doctor', s.full_name,
          'services', coalesce((
            select jsonb_agg(sv.name order by sv.name)
            from public.appointment_services aps join public.services sv on sv.id = aps.service_id
            where aps.appointment_id = a.id), '[]'::jsonb)
        ) order by a.starts_at desc)
      from public.appointments a
      join public.branches b on b.id = a.branch_id
      left join public.staff_profiles s on s.id = a.staff_id
      where a.patient_id = v_patient and a.status not in ('draft', 'tentative')
    ), '[]'::jsonb),
    'invoices', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', i.id, 'number', i.number, 'date', i.invoice_date, 'status', i.status, 'branch', b.name,
          'total_paise', i.total_paise, 'paid_paise', i.amount_paid_paise, 'credited_paise', i.credited_paise,
          'balance_paise', i.balance_paise,
          'items', coalesce((select jsonb_agg(it.description order by it.sort) from public.invoice_items it where it.invoice_id = i.id), '[]'::jsonb)
        ) order by i.invoice_date desc, i.number desc)
      from public.invoices i join public.branches b on b.id = i.branch_id
      where i.patient_id = v_patient and i.status <> 'void'
    ), '[]'::jsonb),
    'wallet_paise', coalesce((select balance_paise from public.wallets where patient_id = v_patient), 0)
  );
end;
$$;
revoke all on function public.portal_my_record() from public, anon;
grant execute on function public.portal_my_record() to authenticated;
