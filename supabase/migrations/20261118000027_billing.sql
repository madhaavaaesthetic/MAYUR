-- 027 · Billing core (plan §4 "010", PRD §6.10): document series, invoices + items, payments with
-- split methods, patient wallet ledger, day close. Credit notes, Razorpay and PDFs follow later.
--
-- Integrity model
--  * GST math happens ONLY in lib/gst.ts. The database re-checks the arithmetic (line totals add up,
--    CGST = SGST, header = sum of lines, round-off within ±50 paise) but not the rates.
--  * Staff can READ via RLS; every write goes through the SECURITY DEFINER functions below, which
--    check permissions (app.has_perm) and branch access themselves. No direct insert/update/delete.
--  * Invoices are final when created (gapless number assigned under a row lock). Corrections = void
--    (kept, number never reused) + new invoice. Payments are reversed, never deleted.
--  * Wallet balance is maintained by trigger from an append-only ledger and can never go negative.
--  * A closed day (day_closures) freezes payments for that branch/date except for super admins.
--
-- Numbering (GST rule: ≤ 16 characters, unique per financial year):
--   tax invoice BAM/26-27/0001 · advance/retainer BAM/A/26-27/0001 · receipt BAM/R/26-27/0001

-- ───────────── Tables ─────────────

create table public.document_series (
  branch_id  uuid not null references public.branches (id),
  kind       text not null check (kind in ('tax', 'retainer', 'receipt', 'credit_note')),
  fy         text not null check (fy ~ '^[0-9]{2}-[0-9]{2}$'),
  next_no    integer not null default 1,
  primary key (branch_id, kind, fy)
);

create table public.invoices (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  branch_id        uuid not null references public.branches (id),
  patient_id       uuid not null references public.patients (id),
  type             text not null default 'tax' check (type in ('tax', 'retainer')),
  number           text not null unique,
  invoice_date     date not null,
  status           text not null default 'unpaid' check (status in ('unpaid', 'partial', 'paid', 'void')),
  revenue_source   text not null check (length(trim(revenue_source)) > 0),
  salesperson_id   uuid references public.staff_profiles (id),
  appointment_id   uuid references public.appointments (id),
  inter_state      boolean not null default false,
  gross_paise      bigint not null check (gross_paise >= 0),
  discount_paise   bigint not null check (discount_paise >= 0),
  taxable_paise    bigint not null check (taxable_paise >= 0),
  cgst_paise       bigint not null check (cgst_paise >= 0),
  sgst_paise       bigint not null check (sgst_paise >= 0),
  igst_paise       bigint not null check (igst_paise >= 0),
  round_off_paise  integer not null default 0 check (round_off_paise between -50 and 50),
  total_paise      bigint not null check (total_paise >= 0),
  amount_paid_paise bigint not null default 0,
  balance_paise    bigint generated always as (total_paise - amount_paid_paise) stored,
  notes            text,
  void_reason      text,
  voided_at        timestamptz,
  voided_by        uuid references public.staff_profiles (id),
  created_by       uuid references public.staff_profiles (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (amount_paid_paise between 0 and total_paise),
  check (total_paise = taxable_paise + cgst_paise + sgst_paise + igst_paise + round_off_paise),
  check (cgst_paise = sgst_paise),
  check (status <> 'void' or (void_reason is not null and amount_paid_paise = 0))
);
create index invoices_branch_date_idx on public.invoices (branch_id, invoice_date);
create index invoices_patient_idx on public.invoices (patient_id, invoice_date);
create index invoices_business_idx on public.invoices (business_id);
create index invoices_salesperson_idx on public.invoices (salesperson_id);
create index invoices_appointment_idx on public.invoices (appointment_id);
create index invoices_open_idx on public.invoices (branch_id) where status in ('unpaid', 'partial');
create index invoices_created_by_idx on public.invoices (created_by);
create index invoices_voided_by_idx on public.invoices (voided_by);

create table public.invoice_items (
  id              uuid primary key default app.uuid7(),
  invoice_id      uuid not null references public.invoices (id),
  sort            smallint not null,
  kind            text not null check (kind in ('service', 'package', 'product', 'consultation', 'other')),
  ref_id          uuid,
  description     text not null check (length(trim(description)) > 0),
  sac_code        text check (sac_code is null or sac_code ~ '^[0-9]{4,8}$'),
  qty             numeric(10, 3) not null check (qty > 0),
  rate_paise      bigint not null check (rate_paise >= 0),
  discount_label  text,
  gst_pct         numeric(5, 2) not null check (gst_pct between 0 and 40),
  gst_mode        text not null check (gst_mode in ('incl', 'excl')),
  taxable         boolean not null,
  gross_paise     bigint not null check (gross_paise >= 0),
  discount_paise  bigint not null check (discount_paise >= 0),
  taxable_paise   bigint not null check (taxable_paise >= 0),
  cgst_paise      bigint not null check (cgst_paise >= 0),
  sgst_paise      bigint not null check (sgst_paise >= 0),
  igst_paise      bigint not null check (igst_paise >= 0),
  total_paise     bigint not null check (total_paise >= 0),
  performed_by    uuid references public.staff_profiles (id),
  unique (invoice_id, sort),
  check (discount_paise <= gross_paise),
  check (total_paise = taxable_paise + cgst_paise + sgst_paise + igst_paise),
  check (cgst_paise = sgst_paise and (igst_paise = 0 or cgst_paise = 0)),
  check (
    case
      when not taxable or gst_pct = 0 then cgst_paise + igst_paise = 0 and total_paise = gross_paise - discount_paise
      when gst_mode = 'excl' then taxable_paise = gross_paise - discount_paise
      else total_paise = gross_paise - discount_paise
    end
  )
);
create index invoice_items_ref_idx on public.invoice_items (ref_id);
create index invoice_items_performed_by_idx on public.invoice_items (performed_by);

create table public.payments (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  branch_id        uuid not null references public.branches (id),
  patient_id       uuid not null references public.patients (id),
  -- Null = advance / wallet top-up not tied to an invoice.
  invoice_id       uuid references public.invoices (id),
  receipt_number   text not null unique,
  amount_paise     bigint not null check (amount_paise > 0),
  received_at      timestamptz not null default now(),
  received_by      uuid references public.staff_profiles (id),
  status           text not null default 'completed' check (status in ('completed', 'reversed')),
  notes            text,
  reversed_at      timestamptz,
  reversed_by      uuid references public.staff_profiles (id),
  reversal_reason  text,
  created_at       timestamptz not null default now(),
  check (status <> 'reversed' or reversal_reason is not null)
);
create index payments_branch_time_idx on public.payments (branch_id, received_at);
create index payments_patient_idx on public.payments (patient_id, received_at);
create index payments_invoice_idx on public.payments (invoice_id);
create index payments_business_idx on public.payments (business_id);
create index payments_received_by_idx on public.payments (received_by);
create index payments_reversed_by_idx on public.payments (reversed_by);

create table public.payment_splits (
  id            uuid primary key default app.uuid7(),
  payment_id    uuid not null references public.payments (id),
  method        text not null check (method in ('cash', 'card', 'upi', 'bank', 'wallet', 'razorpay', 'other')),
  amount_paise  bigint not null check (amount_paise > 0),
  txn_ref       text,
  remarks       text
);
create index payment_splits_payment_idx on public.payment_splits (payment_id);

create table public.wallets (
  patient_id     uuid primary key references public.patients (id),
  business_id    uuid not null references public.businesses (id),
  balance_paise  bigint not null default 0 check (balance_paise >= 0),
  updated_at     timestamptz not null default now()
);
create index wallets_business_idx on public.wallets (business_id);

create table public.wallet_transactions (
  id            uuid primary key default app.uuid7(),
  patient_id    uuid not null references public.wallets (patient_id),
  kind          text not null check (kind in ('topup', 'payment', 'refund', 'adjustment', 'import', 'reversal')),
  amount_paise  bigint not null check (amount_paise <> 0),  -- signed: + credit, − debit
  balance_after bigint not null,
  payment_id    uuid references public.payments (id),
  invoice_id    uuid references public.invoices (id),
  remarks       text,
  created_by    uuid references public.staff_profiles (id),
  created_at    timestamptz not null default now()
);
create index wallet_transactions_patient_idx on public.wallet_transactions (patient_id, created_at);
create index wallet_transactions_payment_idx on public.wallet_transactions (payment_id);
create index wallet_transactions_invoice_idx on public.wallet_transactions (invoice_id);
create index wallet_transactions_created_by_idx on public.wallet_transactions (created_by);

create table public.day_closures (
  branch_id   uuid not null references public.branches (id),
  day         date not null,
  totals      jsonb not null,
  closed_by   uuid references public.staff_profiles (id),
  closed_at   timestamptz not null default now(),
  primary key (branch_id, day)
);
create index day_closures_closed_by_idx on public.day_closures (closed_by);

create trigger invoices_updated_at before update on public.invoices for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.invoices for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.payments for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.wallet_transactions for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.day_closures for each row execute function app.audit_row();

insert into public.settings (business_id, branch_id, key, value)
select id, null, 'billing.round_to_rupee', 'true'::jsonb from public.businesses
on conflict (business_id, branch_id, key) do nothing;

-- ───────────── Helpers ─────────────

/** Indian financial year label for a date: 2026-11-18 → '26-27', 2027-02-01 → '26-27'. */
create or replace function app.fy_label(d date)
returns text language sql immutable set search_path = '' as $$
  select case when extract(month from d) >= 4
    then to_char(d, 'YY') || '-' || to_char(d + interval '1 year', 'YY')
    else to_char(d - interval '1 year', 'YY') || '-' || to_char(d, 'YY') end
$$;

/** Next gapless document number for a branch/kind/FY (row-locked; rolls back with the caller). */
create or replace function app.next_document_number(p_branch uuid, p_kind text, p_date date)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_code text;
  v_fy text := app.fy_label(p_date);
  v_no integer;
begin
  select code into v_code from public.branches where id = p_branch;
  insert into public.document_series (branch_id, kind, fy) values (p_branch, p_kind, v_fy) on conflict do nothing;
  update public.document_series set next_no = next_no + 1
   where branch_id = p_branch and kind = p_kind and fy = v_fy
  returning next_no - 1 into v_no;
  return v_code
    || case p_kind when 'retainer' then '/A' when 'receipt' then '/R' when 'credit_note' then '/C' else '' end
    || '/' || v_fy || '/' || lpad(v_no::text, greatest(4, length(v_no::text)), '0');
end;
$$;

/** Branch-local calendar date of an instant. */
create or replace function app.branch_date(p_branch uuid, p_at timestamptz)
returns date language sql stable security definer set search_path = '' as $$
  select (p_at at time zone coalesce((select timezone from public.branches where id = p_branch), 'Asia/Kolkata'))::date
$$;

create or replace function app.day_closed(p_branch uuid, p_day date)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.day_closures where branch_id = p_branch and day = p_day)
$$;

/** Permission + branch gate shared by the billing functions. Returns the caller's staff id. */
create or replace function app.billing_gate(p_branch uuid, p_action text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_perm('billing', p_action) then
    raise exception 'You don''t have permission to do this (billing.%)', p_action using errcode = '42501';
  end if;
  if p_branch is not null and p_branch not in (select app.accessible_branch_ids()) then
    raise exception 'You don''t have access to this branch' using errcode = '42501';
  end if;
  return app.staff_id();
end;
$$;

/** Wallet balance follows its append-only ledger. */
create or replace function app.wallet_apply()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.wallets set balance_paise = balance_paise + new.amount_paise, updated_at = now()
   where patient_id = new.patient_id
  returning balance_paise into new.balance_after;
  if new.balance_after is null then
    raise exception 'Wallet not found';
  end if;
  return new;
end;
$$;
create trigger wallet_apply before insert on public.wallet_transactions for each row execute function app.wallet_apply();

create or replace function app.wallet_ensure(p_patient uuid)
returns void language sql security definer set search_path = '' as $$
  insert into public.wallets (patient_id, business_id)
  select id, business_id from public.patients where id = p_patient
  on conflict (patient_id) do nothing
$$;

-- ───────────── Write API ─────────────

/**
 * Creates a final invoice from lines already computed by lib/gst.ts.
 * p_header: branch_id, patient_id, type, invoice_date, revenue_source, salesperson_id?, appointment_id?, inter_state, notes?,
 *           gross_paise, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, round_off_paise, total_paise
 * p_items:  [{ kind, ref_id?, description, sac_code?, qty, rate_paise, discount_label?, gst_pct, gst_mode, taxable,
 *              gross_paise, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, performed_by? }]
 */
create or replace function public.create_invoice(p_header jsonb, p_items jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_branch uuid := (p_header->>'branch_id')::uuid;
  v_patient uuid := (p_header->>'patient_id')::uuid;
  v_type text := coalesce(p_header->>'type', 'tax');
  v_date date := coalesce((p_header->>'invoice_date')::date, app.branch_date(v_branch, now()));
  v_staff uuid := app.billing_gate(v_branch, 'create');
  v_business uuid;
  v_id uuid;
  v_item jsonb;
  v_sort smallint := 0;
  s record;
begin
  select business_id into v_business from public.branches where id = v_branch and is_active;
  if v_business is null then raise exception 'Unknown branch'; end if;
  if not exists (select 1 from public.patients where id = v_patient and business_id = v_business) then
    raise exception 'Patient not found in this business';
  end if;
  if p_header->>'salesperson_id' is not null and not exists (
    select 1 from public.staff_profiles where id = (p_header->>'salesperson_id')::uuid and business_id = v_business) then
    raise exception 'Unknown salesperson';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'An invoice needs at least one line' using errcode = '23514';
  end if;
  if jsonb_array_length(p_items) > 200 then raise exception 'Too many lines'; end if;
  if v_date > app.branch_date(v_branch, now()) then
    raise exception 'Invoice date can''t be in the future' using errcode = '23514';
  end if;
  if app.day_closed(v_branch, v_date) and not app.is_super_admin() then
    raise exception 'That day is closed; ask a super admin' using errcode = '23514';
  end if;

  insert into public.invoices (business_id, branch_id, patient_id, type, number, invoice_date, revenue_source, salesperson_id,
    appointment_id, inter_state, gross_paise, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise,
    round_off_paise, total_paise, notes, created_by)
  values (v_business, v_branch, v_patient, v_type, app.next_document_number(v_branch, v_type, v_date), v_date,
    trim(p_header->>'revenue_source'), (p_header->>'salesperson_id')::uuid, (p_header->>'appointment_id')::uuid,
    coalesce((p_header->>'inter_state')::boolean, false),
    (p_header->>'gross_paise')::bigint, (p_header->>'discount_paise')::bigint, (p_header->>'taxable_paise')::bigint,
    (p_header->>'cgst_paise')::bigint, (p_header->>'sgst_paise')::bigint, (p_header->>'igst_paise')::bigint,
    coalesce((p_header->>'round_off_paise')::integer, 0), (p_header->>'total_paise')::bigint,
    nullif(trim(p_header->>'notes'), ''), v_staff)
  returning id into v_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sort := v_sort + 1;
    insert into public.invoice_items (invoice_id, sort, kind, ref_id, description, sac_code, qty, rate_paise, discount_label,
      gst_pct, gst_mode, taxable, gross_paise, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, performed_by)
    values (v_id, v_sort, v_item->>'kind', (v_item->>'ref_id')::uuid, trim(v_item->>'description'), nullif(v_item->>'sac_code', ''),
      (v_item->>'qty')::numeric, (v_item->>'rate_paise')::bigint, nullif(v_item->>'discount_label', ''),
      (v_item->>'gst_pct')::numeric, v_item->>'gst_mode', (v_item->>'taxable')::boolean,
      (v_item->>'gross_paise')::bigint, (v_item->>'discount_paise')::bigint, (v_item->>'taxable_paise')::bigint,
      (v_item->>'cgst_paise')::bigint, (v_item->>'sgst_paise')::bigint, (v_item->>'igst_paise')::bigint,
      (v_item->>'total_paise')::bigint, (v_item->>'performed_by')::uuid);
  end loop;

  -- Header must equal the sum of its lines; inter-state invoices carry IGST only, intra-state CGST/SGST only.
  select sum(gross_paise) g, sum(discount_paise) d, sum(taxable_paise) t, sum(cgst_paise) c, sum(sgst_paise) sg, sum(igst_paise) i
    into s from public.invoice_items where invoice_id = v_id;
  if exists (select 1 from public.invoices where id = v_id and (gross_paise, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise)
             is distinct from (s.g, s.d, s.t, s.c, s.sg, s.i)) then
    raise exception 'Invoice totals don''t match its lines' using errcode = '23514';
  end if;
  if exists (select 1 from public.invoices where id = v_id and ((inter_state and cgst_paise > 0) or (not inter_state and igst_paise > 0))) then
    raise exception 'Tax type doesn''t match the place of supply' using errcode = '23514';
  end if;
  return v_id;
end;
$$;

/**
 * Records money received. With p_invoice it settles (part of) that invoice; without, it is an advance
 * that tops up the patient's wallet. p_splits: [{ method, amount_paise, txn_ref?, remarks? }].
 * Wallet splits debit the wallet (only against an invoice).
 */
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
      status = case when amount_paid_paise + v_total >= total_paise then 'paid' else 'partial' end
     where id = p_invoice;
  end if;
  return v_id;
end;
$$;

/** Reverses a payment (wrong amount, bounced cheque …): invoice balance reopens; wallet effects are undone. */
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
    select coalesce(sum(amount_paise), 0) into v_wallet from public.payment_splits where payment_id = p_payment and method = 'wallet';
    if v_wallet > 0 then
      insert into public.wallet_transactions (patient_id, kind, amount_paise, balance_after, payment_id, invoice_id, remarks, created_by)
      values (v_pay.patient_id, 'reversal', v_wallet, 0, p_payment, v_pay.invoice_id, trim(p_reason), v_staff);
    end if;
    update public.invoices set amount_paid_paise = amount_paid_paise - v_pay.amount_paise,
      status = case when amount_paid_paise - v_pay.amount_paise = 0 then 'unpaid' else 'partial' end
     where id = v_pay.invoice_id;
  end if;
end;
$$;

/** Voids an unpaid invoice. Its number is kept (never reused) so the series stays gapless. */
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
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason' using errcode = '23514'; end if;
  if app.day_closed(v_inv.branch_id, v_inv.invoice_date) and not app.is_super_admin() then
    raise exception 'That day is closed; ask a super admin' using errcode = '23514';
  end if;
  update public.invoices set status = 'void', void_reason = trim(p_reason), voided_at = now(), voided_by = v_staff where id = p_invoice;
end;
$$;

/** Manual wallet credit/debit (opening balance, goodwill, correction). Signed amount. */
create or replace function public.adjust_wallet(p_patient uuid, p_amount_paise bigint, p_kind text, p_remarks text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := app.billing_gate(null, 'approve');
  v_after bigint;
begin
  if p_kind not in ('adjustment', 'import') then raise exception 'Unknown adjustment type'; end if;
  if p_amount_paise = 0 then raise exception 'Amount can''t be zero' using errcode = '23514'; end if;
  if coalesce(trim(p_remarks), '') = '' then raise exception 'Give a reason' using errcode = '23514'; end if;
  if not exists (select 1 from public.patients where id = p_patient and business_id = app.staff_business_id()) then
    raise exception 'Patient not found';
  end if;
  perform app.wallet_ensure(p_patient);
  insert into public.wallet_transactions (patient_id, kind, amount_paise, balance_after, remarks, created_by)
  values (p_patient, p_kind, p_amount_paise, 0, trim(p_remarks), v_staff)
  returning balance_after into v_after;
  return v_after;
end;
$$;

/** Closes a branch day: snapshots collections by method and freezes that day's payments. */
create or replace function public.close_day(p_branch uuid, p_day date)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := app.billing_gate(p_branch, 'approve');
  v_totals jsonb;
begin
  if p_day > app.branch_date(p_branch, now()) then raise exception 'Can''t close a future day' using errcode = '23514'; end if;
  if app.day_closed(p_branch, p_day) then raise exception 'Day already closed' using errcode = '23514'; end if;
  select jsonb_build_object(
      'by_method', coalesce((select jsonb_object_agg(method, total) from (
          select s.method, sum(s.amount_paise) total
          from public.payments p join public.payment_splits s on s.payment_id = p.id
          where p.branch_id = p_branch and p.status = 'completed' and app.branch_date(p_branch, p.received_at) = p_day
          group by s.method) m), '{}'::jsonb),
      'payments', (select count(*) from public.payments p where p.branch_id = p_branch and p.status = 'completed' and app.branch_date(p_branch, p.received_at) = p_day),
      'collected_paise', (select coalesce(sum(amount_paise), 0) from public.payments p where p.branch_id = p_branch and p.status = 'completed' and app.branch_date(p_branch, p.received_at) = p_day),
      'invoiced_paise', (select coalesce(sum(total_paise), 0) from public.invoices i where i.branch_id = p_branch and i.status <> 'void' and i.invoice_date = p_day),
      'invoices', (select count(*) from public.invoices i where i.branch_id = p_branch and i.status <> 'void' and i.invoice_date = p_day))
    into v_totals;
  insert into public.day_closures (branch_id, day, totals, closed_by) values (p_branch, p_day, v_totals, v_staff);
  return v_totals;
end;
$$;

-- ───────────── Grants & RLS ─────────────

revoke all on public.document_series, public.invoices, public.invoice_items, public.payments, public.payment_splits,
  public.wallets, public.wallet_transactions, public.day_closures from anon, authenticated;
grant select on public.invoices, public.invoice_items, public.payments, public.payment_splits,
  public.wallets, public.wallet_transactions, public.day_closures to authenticated;

alter table public.document_series enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.payments enable row level security;
alter table public.payment_splits enable row level security;
alter table public.wallets enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.day_closures enable row level security;

create policy invoices_select on public.invoices for select to authenticated
  using (((select app.has_perm('billing', 'view')) and branch_id in (select app.accessible_branch_ids()))
         or (patient_id = (select app.patient_id()) and status <> 'void'));
create policy invoice_items_select on public.invoice_items for select to authenticated
  using (exists (select 1 from public.invoices i where i.id = invoice_items.invoice_id));
create policy payments_select on public.payments for select to authenticated
  using (((select app.has_perm('billing', 'view')) and branch_id in (select app.accessible_branch_ids()))
         or patient_id = (select app.patient_id()));
create policy payment_splits_select on public.payment_splits for select to authenticated
  using (exists (select 1 from public.payments p where p.id = payment_splits.payment_id));
-- Wallets are business-wide (a patient can spend Thane credit in Berhampur).
create policy wallets_select on public.wallets for select to authenticated
  using (((select app.has_perm('billing', 'view')) and business_id = (select app.staff_business_id()))
         or patient_id = (select app.patient_id()));
create policy wallet_transactions_select on public.wallet_transactions for select to authenticated
  using (exists (select 1 from public.wallets w where w.patient_id = wallet_transactions.patient_id));
create policy day_closures_select on public.day_closures for select to authenticated
  using ((select app.has_perm('billing', 'view')) and branch_id in (select app.accessible_branch_ids()));

revoke all on function public.create_invoice(jsonb, jsonb), public.record_payment(uuid, uuid, uuid, jsonb, timestamptz, text),
  public.reverse_payment(uuid, text), public.void_invoice(uuid, text), public.adjust_wallet(uuid, bigint, text, text),
  public.close_day(uuid, date) from public, anon;
grant execute on function public.create_invoice(jsonb, jsonb), public.record_payment(uuid, uuid, uuid, jsonb, timestamptz, text),
  public.reverse_payment(uuid, text), public.void_invoice(uuid, text), public.adjust_wallet(uuid, bigint, text, text),
  public.close_day(uuid, date) to authenticated;
revoke all on function app.fy_label(date), app.next_document_number(uuid, text, date), app.branch_date(uuid, timestamptz),
  app.day_closed(uuid, date), app.billing_gate(uuid, text), app.wallet_ensure(uuid) from public, anon;
grant execute on function app.fy_label(date), app.branch_date(uuid, timestamptz), app.day_closed(uuid, date),
  app.billing_gate(uuid, text) to authenticated;
