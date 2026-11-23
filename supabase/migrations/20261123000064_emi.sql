-- 064 · EMI (third-party financing, e.g. Savein). The financier pays the clinic; the patient repays the
-- financier monthly. MAYUR records the plan and its schedule, shows both on the invoice and in the portal,
-- reminds the patient before each instalment, and lets billing staff mark instalments paid / missed.

alter table public.payment_splits drop constraint payment_splits_method_check;
alter table public.payment_splits add constraint payment_splits_method_check
  check (method in ('cash', 'card', 'upi', 'bank', 'wallet', 'razorpay', 'emi', 'other'));

create table public.emi_plans (
  id                   uuid primary key default app.uuid7(),
  business_id          uuid not null references public.businesses (id),
  branch_id            uuid not null references public.branches (id),
  patient_id           uuid not null references public.patients (id),
  invoice_id           uuid not null references public.invoices (id),
  payment_id           uuid references public.payments (id),
  provider             text not null check (length(trim(provider)) between 2 and 60),
  reference_no         text not null check (length(trim(reference_no)) between 3 and 60),
  financed_paise       bigint not null check (financed_paise > 0),
  down_payment_paise   bigint not null default 0 check (down_payment_paise >= 0),
  tenure_months        integer not null check (tenure_months between 1 and 60),
  emi_paise            bigint not null check (emi_paise > 0),
  interest_pct         numeric(5, 2) not null default 0 check (interest_pct between 0 and 60),
  processing_fee_paise bigint not null default 0 check (processing_fee_paise >= 0),
  first_due_date       date not null,
  status               text not null default 'active' check (status in ('active', 'closed', 'cancelled')),
  closed_reason        text,
  notes                text check (notes is null or length(notes) <= 500),
  created_by           uuid references public.staff_profiles (id),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (status = 'active' or closed_reason is not null)
);
create index emi_plans_invoice_idx on public.emi_plans (invoice_id);
create index emi_plans_patient_idx on public.emi_plans (patient_id);
create index emi_plans_branch_idx on public.emi_plans (branch_id, status);
create index emi_plans_payment_idx on public.emi_plans (payment_id);
create index emi_plans_business_idx on public.emi_plans (business_id);
create index emi_plans_created_by_idx on public.emi_plans (created_by);

create table public.emi_installments (
  id             uuid primary key default app.uuid7(),
  plan_id        uuid not null references public.emi_plans (id),
  seq            integer not null check (seq > 0),
  due_date       date not null,
  amount_paise   bigint not null check (amount_paise > 0),
  status         text not null default 'due' check (status in ('due', 'paid', 'missed', 'waived')),
  paid_on        date,
  reference      text check (reference is null or length(reference) <= 80),
  note           text check (note is null or length(note) <= 300),
  reminded_stage smallint not null default 0, -- 1 = 3-day reminder sent, 2 = due-day reminder sent
  updated_by     uuid references public.staff_profiles (id),
  updated_at     timestamptz not null default now(),
  unique (plan_id, seq),
  check (status <> 'paid' or paid_on is not null)
);
create index emi_installments_due_idx on public.emi_installments (status, due_date);
create index emi_installments_updated_by_idx on public.emi_installments (updated_by);

alter table public.emi_plans enable row level security;
alter table public.emi_installments enable row level security;

-- Staff with billing access at the branch, or the patient (or their guardian's active profile) for their own plan.
create policy emi_plans_select on public.emi_plans for select to authenticated using (
  ((select app.has_perm('billing', 'view')) and branch_id in (select app.accessible_branch_ids()))
  or patient_id = (select app.patient_id())
);
create policy emi_installments_select on public.emi_installments for select to authenticated using (
  exists (select 1 from public.emi_plans p where p.id = plan_id)
);

-- Writes only through the functions below.
revoke all on public.emi_plans, public.emi_installments from anon, authenticated;
grant select on public.emi_plans, public.emi_installments to authenticated;

create trigger audit after insert or update or delete on public.emi_plans for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.emi_installments for each row execute function app.audit_row();
create trigger emi_plans_updated_at before update on public.emi_plans for each row execute function app.set_updated_at();

/**
 * Take a payment where part (or all) is financed by EMI. Records the payment exactly like record_payment
 * (same checks), then the EMI plan and its monthly schedule — one transaction, so neither exists alone.
 * p_emi: { provider, reference_no, tenure_months, emi_paise, interest_pct?, processing_fee_paise?, first_due_date, notes? }
 */
create or replace function public.record_payment_with_emi(
  p_branch uuid, p_patient uuid, p_invoice uuid, p_splits jsonb, p_emi jsonb, p_notes text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := app.billing_gate(p_branch, 'edit');
  v_payment uuid;
  v_emi_total bigint;
  v_other bigint;
  v_tenure integer := (p_emi->>'tenure_months')::integer;
  v_emi bigint := (p_emi->>'emi_paise')::bigint;
  v_first date := (p_emi->>'first_due_date')::date;
  v_plan uuid;
  v_inv public.invoices;
  i integer;
begin
  if p_invoice is null then raise exception 'EMI can only be used against an invoice' using errcode = '23514'; end if;
  select * into v_inv from public.invoices where id = p_invoice;
  if v_inv.id is null or v_inv.branch_id <> p_branch or v_inv.patient_id <> p_patient then raise exception 'Invoice not found for this patient and branch'; end if;

  select coalesce(sum((x->>'amount_paise')::bigint) filter (where x->>'method' = 'emi'), 0),
         coalesce(sum((x->>'amount_paise')::bigint) filter (where x->>'method' <> 'emi'), 0)
    into v_emi_total, v_other
    from jsonb_array_elements(p_splits) x;
  if (select count(*) from jsonb_array_elements(p_splits) x where x->>'method' = 'emi') <> 1 then
    raise exception 'Add exactly one EMI line' using errcode = '23514';
  end if;
  if coalesce(trim(p_emi->>'provider'), '') = '' then raise exception 'Choose the EMI provider' using errcode = '23514'; end if;
  if length(coalesce(trim(p_emi->>'reference_no'), '')) < 3 then raise exception 'Enter the EMI loan / application reference number' using errcode = '23514'; end if;
  if v_tenure is null or v_tenure not between 1 and 60 then raise exception 'EMI tenure must be 1 to 60 months' using errcode = '23514'; end if;
  if v_emi is null or v_emi <= 0 then raise exception 'Enter the monthly EMI amount' using errcode = '23514'; end if;
  if v_emi * v_tenure < v_emi_total then raise exception 'The instalments add up to less than the financed amount' using errcode = '23514'; end if;
  if v_first is null or v_first < current_date - 31 then raise exception 'Enter the first instalment date' using errcode = '23514'; end if;

  v_payment := public.record_payment(p_branch, p_patient, p_invoice, p_splits, now(), p_notes);

  insert into public.emi_plans (business_id, branch_id, patient_id, invoice_id, payment_id, provider, reference_no, financed_paise,
    down_payment_paise, tenure_months, emi_paise, interest_pct, processing_fee_paise, first_due_date, notes, created_by)
  values (v_inv.business_id, p_branch, p_patient, p_invoice, v_payment, trim(p_emi->>'provider'), trim(p_emi->>'reference_no'), v_emi_total,
    v_other, v_tenure, v_emi, coalesce((p_emi->>'interest_pct')::numeric, 0), coalesce((p_emi->>'processing_fee_paise')::bigint, 0),
    v_first, nullif(trim(p_emi->>'notes'), ''), v_staff)
  returning id into v_plan;

  for i in 1..v_tenure loop
    insert into public.emi_installments (plan_id, seq, due_date, amount_paise)
    values (v_plan, i, (v_first + make_interval(months => i - 1))::date, v_emi);
  end loop;

  perform app.notify_patient(p_patient, 'EMI set up · ' || trim(p_emi->>'provider'),
    v_tenure || ' monthly instalments of ₹' || to_char(v_emi / 100.0, 'FM99,99,99,990.00') || ', first on ' || to_char(v_first, 'FMDD Mon YYYY') || '.', '/p/bills');
  return v_payment;
end;
$$;

/** Billing staff mark an instalment paid / missed / waived (as confirmed with the EMI provider). */
create or replace function public.update_emi_installment(p_installment uuid, p_status text, p_paid_on date, p_reference text, p_note text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_inst public.emi_installments;
  v_plan public.emi_plans;
  v_staff uuid;
begin
  select * into v_inst from public.emi_installments where id = p_installment for update;
  if v_inst.id is null then raise exception 'Instalment not found'; end if;
  select * into v_plan from public.emi_plans where id = v_inst.plan_id;
  v_staff := app.billing_gate(v_plan.branch_id, case when p_status = 'waived' then 'approve' else 'edit' end);
  if p_status not in ('due', 'paid', 'missed', 'waived') then raise exception 'Unknown status'; end if;
  if v_plan.status <> 'active' and p_status <> v_inst.status then raise exception 'This EMI plan is %', v_plan.status using errcode = '23514'; end if;
  if p_status = 'paid' and p_paid_on is null then raise exception 'Enter the date it was paid' using errcode = '23514'; end if;
  if p_status = 'paid' and p_paid_on > current_date then raise exception 'Paid date can''t be in the future' using errcode = '23514'; end if;
  update public.emi_installments
     set status = p_status,
         paid_on = case when p_status = 'paid' then p_paid_on end,
         reference = nullif(trim(coalesce(p_reference, '')), ''),
         note = nullif(trim(coalesce(p_note, '')), ''),
         updated_by = v_staff, updated_at = now()
   where id = p_installment;
  -- Everything settled → the plan closes itself.
  if not exists (select 1 from public.emi_installments where plan_id = v_plan.id and status in ('due', 'missed')) then
    update public.emi_plans set status = 'closed', closed_reason = 'All instalments settled' where id = v_plan.id and status = 'active';
  end if;
end;
$$;

/** Managers close a plan early (foreclosed with the provider) or cancel one entered by mistake. */
create or replace function public.close_emi_plan(p_plan uuid, p_status text, p_reason text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.emi_plans;
begin
  select * into v_plan from public.emi_plans where id = p_plan for update;
  if v_plan.id is null then raise exception 'EMI plan not found'; end if;
  perform app.billing_gate(v_plan.branch_id, 'approve');
  if p_status not in ('closed', 'cancelled') then raise exception 'Unknown status'; end if;
  if v_plan.status <> 'active' then raise exception 'This EMI plan is already %', v_plan.status using errcode = '23514'; end if;
  if length(coalesce(trim(p_reason), '')) < 3 then raise exception 'Give a reason' using errcode = '23514'; end if;
  update public.emi_plans set status = p_status, closed_reason = trim(p_reason) where id = p_plan;
end;
$$;

-- Reversing the payment that carried the EMI cancels its plan (no orphan schedule keeps reminding).
create or replace function app.emi_on_payment_reversed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'reversed' and old.status <> 'reversed' then
    update public.emi_plans set status = 'cancelled', closed_reason = 'Payment reversed: ' || coalesce(new.reversal_reason, '')
     where payment_id = new.id and status = 'active';
  end if;
  return null;
end;
$$;
create trigger payments_emi_reversed after update of status on public.payments for each row execute function app.emi_on_payment_reversed();

/** Daily 09:00 IST: remind patients 3 days before and on the due date; tell billing staff about overdue ones. */
create or replace function app.emi_reminders() returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  for r in
    select i.id, i.seq, i.due_date, i.amount_paise, i.reminded_stage, p.patient_id, p.provider, p.tenure_months
      from public.emi_installments i join public.emi_plans p on p.id = i.plan_id
     where p.status = 'active' and i.status = 'due'
       and ((i.due_date = v_today + 3 and i.reminded_stage < 1) or (i.due_date = v_today and i.reminded_stage < 2))
  loop
    perform app.notify_patient(r.patient_id,
      case when r.due_date = v_today then 'EMI instalment due today' else 'EMI instalment due on ' || to_char(r.due_date, 'FMDD Mon') end,
      'Instalment ' || r.seq || ' of ' || r.tenure_months || ' · ₹' || to_char(r.amount_paise / 100.0, 'FM99,99,99,990.00') || ' to ' || r.provider || '. Keep the balance in your account so it isn''t missed.',
      '/p/bills');
    update public.emi_installments set reminded_stage = case when r.due_date = v_today then 2 else 1 end where id = r.id;
  end loop;

  for r in
    select p.branch_id, count(*) n
      from public.emi_installments i join public.emi_plans p on p.id = i.plan_id
     where p.status = 'active' and i.status = 'due' and i.due_date < v_today
     group by p.branch_id
  loop
    perform app.notify_staff(app.staff_in_role(r.branch_id, 'front_desk') || app.staff_in_role(r.branch_id, 'accountant') || app.staff_in_role(r.branch_id, 'branch_manager'),
      'emi', r.n || ' EMI instalment' || case when r.n = 1 then '' else 's' end || ' overdue',
      'Check with the EMI provider and mark them paid or missed.', '/billing?tab=emi');
  end loop;
end;
$$;

revoke all on function public.record_payment_with_emi(uuid, uuid, uuid, jsonb, jsonb, text) from public, anon;
revoke all on function public.update_emi_installment(uuid, text, date, text, text) from public, anon;
revoke all on function public.close_emi_plan(uuid, text, text) from public, anon;
grant execute on function public.record_payment_with_emi(uuid, uuid, uuid, jsonb, jsonb, text) to authenticated;
grant execute on function public.update_emi_installment(uuid, text, date, text, text) to authenticated;
grant execute on function public.close_emi_plan(uuid, text, text) to authenticated;
revoke all on function app.emi_on_payment_reversed() from public, anon, authenticated;
revoke all on function app.emi_reminders() from public, anon, authenticated;

select cron.schedule('mayur-emi-reminders', '30 3 * * *', 'select app.emi_reminders();');
