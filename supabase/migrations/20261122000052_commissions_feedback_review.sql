-- 052 · M6 growth layer part 2.
-- (a) PRD §6.13: high feedback scores prompt a Google review (per-branch review link, min rating).
-- (b) PRD §6.11: commission profiles (TrueAtoms model), accrual ledger generated from invoice lines and
--     package sessions, payouts, monthly targets. Incentive Control master toggle = setting commissions.enabled.

-- ───────────── (a) Google review prompt ─────────────
alter table public.patient_feedback
  add column review_requested_at timestamptz,
  add column review_requested_by uuid references public.staff_profiles (id);
create index patient_feedback_review_by_idx on public.patient_feedback (review_requested_by);

create or replace function public.mark_review_requested(p_feedback uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare f public.patient_feedback;
begin
  select * into f from public.patient_feedback where id = p_feedback;
  if f.id is null or f.branch_id not in (select app.accessible_branch_ids()) then raise exception 'Feedback not found'; end if;
  update public.patient_feedback set review_requested_at = now(), review_requested_by = app.staff_id() where id = f.id and review_requested_at is null;
end;
$$;
revoke all on function public.mark_review_requested(uuid) from public, anon;
grant execute on function public.mark_review_requested(uuid) to authenticated;

-- ───────────── (b) Commissions ─────────────
insert into public.role_permissions (role_key, module, action) values
  ('branch_manager', 'commissions', 'view'),
  ('accountant', 'commissions', 'view'),
  ('accountant', 'commissions', 'approve'),
  ('hr_admin', 'commissions', 'view')
on conflict do nothing;

insert into public.settings (business_id, branch_id, key, value)
select id, null, 'commissions.enabled', 'true'::jsonb from public.businesses
where not exists (select 1 from public.settings s where s.business_id = businesses.id and s.branch_id is null and s.key = 'commissions.enabled');

create table public.commission_profiles (
  id              uuid primary key default app.uuid7(),
  business_id     uuid not null references public.businesses (id),
  name            text not null check (length(trim(name)) > 0),
  status          text not null default 'draft' check (status in ('draft', 'active', 'inactive', 'archived')),
  source          text not null check (source in ('service_sale', 'package_sale', 'product_sale', 'service_performance', 'package_performance')),
  calc            text not null check (calc in ('percent', 'fixed')),
  base            text not null default 'net' check (base in ('gross', 'net')),
  -- percent: % of the base; fixed: paise per unit / session.
  rate            numeric(12, 2) not null check (rate >= 0),
  -- optional tiers on the earner's month-to-date base for this profile: [{from_paise, rate}]
  tiers           jsonb not null default '[]'::jsonb check (jsonb_typeof(tiers) = 'array'),
  effective_from  date not null default current_date,
  effective_to    date,
  branch_ids      uuid[] not null default '{}',
  ref_ids         uuid[] not null default '{}',   -- services / packages / products in scope (empty = all)
  role_keys       text[] not null default '{}',
  staff_ids       uuid[] not null default '{}',
  notes           text,
  created_by      uuid references public.staff_profiles (id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (calc <> 'percent' or rate <= 100),
  check (effective_to is null or effective_to >= effective_from)
);
create index commission_profiles_business_idx on public.commission_profiles (business_id, status);
create index commission_profiles_created_by_idx on public.commission_profiles (created_by);
create trigger commission_profiles_updated_at before update on public.commission_profiles for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.commission_profiles for each row execute function app.audit_row();

create table public.commission_payouts (
  id            uuid primary key default app.uuid7(),
  business_id   uuid not null references public.businesses (id),
  staff_id      uuid not null references public.staff_profiles (id),
  period_to     date not null,
  amount_paise  bigint not null,
  entries       integer not null,
  method        text not null check (method in ('salary', 'bank_transfer', 'upi', 'cash', 'other')),
  reference     text,
  notes         text,
  paid_by       uuid references public.staff_profiles (id),
  paid_at       timestamptz not null default now()
);
create index commission_payouts_staff_idx on public.commission_payouts (staff_id, paid_at desc);
create index commission_payouts_business_idx on public.commission_payouts (business_id);
create index commission_payouts_paid_by_idx on public.commission_payouts (paid_by);
create trigger audit after insert or update or delete on public.commission_payouts for each row execute function app.audit_row();

create table public.commission_entries (
  id                   uuid primary key default app.uuid7(),
  business_id          uuid not null references public.businesses (id),
  branch_id            uuid not null references public.branches (id),
  staff_id             uuid not null references public.staff_profiles (id),
  profile_id           uuid not null references public.commission_profiles (id),
  source               text not null,
  invoice_item_id      uuid references public.invoice_items (id),
  treatment_record_id  uuid references public.treatment_records (id),
  description          text not null,
  base_paise           bigint not null,
  rate_applied         numeric(12, 2) not null,
  amount_paise         bigint not null,
  earned_on            date not null,
  status               text not null default 'accrued' check (status in ('accrued', 'paid', 'reversed')),
  reversal_of          uuid references public.commission_entries (id),
  payout_id            uuid references public.commission_payouts (id),
  created_at           timestamptz not null default now()
);
create unique index commission_entries_item_uq on public.commission_entries (profile_id, staff_id, invoice_item_id) where invoice_item_id is not null and reversal_of is null;
create unique index commission_entries_tr_uq on public.commission_entries (profile_id, staff_id, treatment_record_id) where treatment_record_id is not null and reversal_of is null;
create index commission_entries_staff_idx on public.commission_entries (staff_id, earned_on);
create index commission_entries_branch_idx on public.commission_entries (branch_id, earned_on);
create index commission_entries_business_idx on public.commission_entries (business_id);
create index commission_entries_profile_idx on public.commission_entries (profile_id);
create index commission_entries_item_idx on public.commission_entries (invoice_item_id);
create index commission_entries_tr_idx on public.commission_entries (treatment_record_id);
create index commission_entries_rev_idx on public.commission_entries (reversal_of);
create index commission_entries_payout_idx on public.commission_entries (payout_id);

create table public.staff_targets (
  id            uuid primary key default app.uuid7(),
  business_id   uuid not null references public.businesses (id),
  staff_id      uuid not null references public.staff_profiles (id),
  month         date not null check (extract(day from month) = 1),
  metric        text not null default 'sales' check (metric in ('sales', 'performed')),
  target_paise  bigint not null check (target_paise >= 0),
  set_by        uuid references public.staff_profiles (id),
  updated_at    timestamptz not null default now(),
  unique (staff_id, month, metric)
);
create index staff_targets_business_idx on public.staff_targets (business_id, month);
create index staff_targets_set_by_idx on public.staff_targets (set_by);
create trigger staff_targets_updated_at before update on public.staff_targets for each row execute function app.set_updated_at();

/** One line of earning → an entry per matching active profile (idempotent per profile/staff/line). */
create or replace function app.accrue_commission(
  p_business uuid, p_branch uuid, p_staff uuid, p_source text, p_ref uuid, p_gross bigint, p_net bigint, p_qty numeric,
  p_on date, p_item uuid, p_tr uuid, p_desc text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  pr public.commission_profiles;
  v_role text;
  v_base bigint;
  v_rate numeric;
  v_mtd bigint;
  t jsonb;
begin
  if p_staff is null then return; end if;
  if coalesce((select value from public.settings where business_id = p_business and branch_id is null and key = 'commissions.enabled')::text, 'true') = 'false' then return; end if;
  select role_key into v_role from public.staff_profiles where id = p_staff;
  for pr in
    select * from public.commission_profiles
    where business_id = p_business and status = 'active' and source = p_source
      and p_on >= effective_from and (effective_to is null or p_on <= effective_to)
      and (cardinality(branch_ids) = 0 or p_branch = any (branch_ids))
      and (cardinality(ref_ids) = 0 or p_ref = any (ref_ids))
      and (cardinality(role_keys) = 0 or v_role = any (role_keys))
      and (cardinality(staff_ids) = 0 or p_staff = any (staff_ids))
  loop
    v_base := case when pr.base = 'gross' then p_gross else p_net end;
    v_rate := pr.rate;
    if jsonb_array_length(pr.tiers) > 0 then
      select coalesce(sum(base_paise), 0) into v_mtd from public.commission_entries
      where profile_id = pr.id and staff_id = p_staff and status <> 'reversed' and reversal_of is null and date_trunc('month', earned_on) = date_trunc('month', p_on);
      for t in select * from jsonb_array_elements(pr.tiers) order by (value->>'from_paise')::bigint loop
        if v_mtd + v_base >= (t->>'from_paise')::bigint then v_rate := (t->>'rate')::numeric; end if;
      end loop;
    end if;
    insert into public.commission_entries (business_id, branch_id, staff_id, profile_id, source, invoice_item_id, treatment_record_id, description, base_paise, rate_applied, amount_paise, earned_on)
    values (p_business, p_branch, p_staff, pr.id, p_source, p_item, p_tr, left(p_desc, 200), v_base, v_rate,
      case when pr.calc = 'percent' then round(v_base * v_rate / 100) else round(v_rate * greatest(coalesce(p_qty, 1), 0)) end, p_on)
    on conflict do nothing;
  end loop;
end;
$$;

-- Sales (salesperson) and service performance (performed-by) from each invoice line.
create or replace function app.commission_from_item(p_item uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  it public.invoice_items;
  inv public.invoices;
begin
  select * into it from public.invoice_items where id = p_item;
  select * into inv from public.invoices where id = it.invoice_id;
  if inv.id is null or inv.status = 'void' or inv.type <> 'tax' then return; end if;
  if it.kind in ('service', 'consultation', 'package', 'product') then
    perform app.accrue_commission(inv.business_id, inv.branch_id, inv.salesperson_id,
      case it.kind when 'package' then 'package_sale' when 'product' then 'product_sale' else 'service_sale' end,
      it.ref_id, it.gross_paise, it.taxable_paise, it.qty, inv.invoice_date, it.id, null, inv.number || ' · ' || it.description);
  end if;
  if it.kind in ('service', 'consultation') and it.performed_by is not null then
    perform app.accrue_commission(inv.business_id, inv.branch_id, it.performed_by, 'service_performance',
      it.ref_id, it.gross_paise, it.taxable_paise, it.qty, inv.invoice_date, it.id, null, inv.number || ' · ' || it.description);
  end if;
end;
$$;

create or replace function app.invoice_items_commission()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app.commission_from_item(new.id);
  return null;
end;
$$;
create trigger invoice_items_commission after insert on public.invoice_items for each row execute function app.invoice_items_commission();

-- Package performance: each session done earns the performer price ÷ sessions.
create or replace function app.commission_from_treatment(p_tr uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  tr public.treatment_records;
  pi public.package_instances;
  v_gst numeric;
  v_gross bigint;
begin
  select * into tr from public.treatment_records where id = p_tr;
  if tr.package_session_id is null or tr.performed_by is null then return; end if;
  select i.* into pi from public.package_instance_sessions s join public.package_instances i on i.id = s.instance_id where s.id = tr.package_session_id;
  if pi.id is null or pi.total_sessions < 1 then return; end if;
  select gst_rate into v_gst from public.packages where id = pi.package_id;
  v_gross := round(pi.price_paise::numeric / pi.total_sessions);
  perform app.accrue_commission(tr.business_id, tr.branch_id, tr.performed_by, 'package_performance', pi.package_id,
    v_gross, round(v_gross / (1 + coalesce(v_gst, 0) / 100)), 1, app.branch_date(tr.branch_id, tr.performed_at), null, tr.id,
    pi.name || ' · session · ' || coalesce(tr.procedure_name, ''));
end;
$$;

create or replace function app.treatment_records_commission()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app.commission_from_treatment(new.id);
  return null;
end;
$$;
create trigger treatment_records_commission after insert on public.treatment_records for each row execute function app.treatment_records_commission();

-- A voided invoice reverses its commission: unpaid entries are cancelled, paid ones get a negative entry.
create or replace function app.invoice_void_commission()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'void' and old.status <> 'void' then
    insert into public.commission_entries (business_id, branch_id, staff_id, profile_id, source, invoice_item_id, description, base_paise, rate_applied, amount_paise, earned_on, reversal_of)
    select e.business_id, e.branch_id, e.staff_id, e.profile_id, e.source, e.invoice_item_id, 'Reversal (invoice void) · ' || e.description, -e.base_paise, e.rate_applied, -e.amount_paise,
      app.branch_date(new.branch_id, now()), e.id
    from public.commission_entries e join public.invoice_items it on it.id = e.invoice_item_id
    where it.invoice_id = new.id and e.status = 'paid' and e.reversal_of is null;
    update public.commission_entries e set status = 'reversed'
    from public.invoice_items it where it.id = e.invoice_item_id and it.invoice_id = new.id and e.status = 'accrued' and e.reversal_of is null;
  end if;
  return null;
end;
$$;
create trigger invoices_void_commission after update of status on public.invoices for each row execute function app.invoice_void_commission();

/** Re-run accrual for a period (after adding or correcting a profile). Existing entries are kept. */
create or replace function public.recalculate_commissions(p_from date, p_to date)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_before integer;
  r record;
begin
  if not app.has_perm('commissions', 'edit') then raise exception 'Only an admin can recalculate commissions' using errcode = '42501'; end if;
  if p_to < p_from or p_to - p_from > 400 then raise exception 'Choose a period of up to 400 days' using errcode = '23514'; end if;
  select count(*) into v_before from public.commission_entries where business_id = app.staff_business_id();
  for r in select it.id from public.invoice_items it join public.invoices i on i.id = it.invoice_id
           where i.business_id = app.staff_business_id() and i.status <> 'void' and i.invoice_date between p_from and p_to loop
    perform app.commission_from_item(r.id);
  end loop;
  for r in select id from public.treatment_records where business_id = app.staff_business_id() and package_session_id is not null
           and app.branch_date(branch_id, performed_at) between p_from and p_to loop
    perform app.commission_from_treatment(r.id);
  end loop;
  return (select count(*) from public.commission_entries where business_id = app.staff_business_id()) - v_before;
end;
$$;

/**
 * Pays out everything earned up to p_to that is payable: sales on fully paid invoices, performance always.
 * Negative (reversal) entries net off. Returns the payout id.
 */
create or replace function public.record_commission_payout(p_staff uuid, p_to date, p_method text, p_reference text, p_notes text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_sum bigint;
  v_n integer;
  v_business uuid;
  v_ids uuid[];
begin
  if not app.has_perm('commissions', 'approve') then raise exception 'Only accounts can record payouts' using errcode = '42501'; end if;
  select business_id into v_business from public.staff_profiles where id = p_staff;
  if v_business is distinct from app.staff_business_id() then raise exception 'Staff member not found'; end if;
  select coalesce(array_agg(e.id), '{}'), coalesce(sum(e.amount_paise), 0), count(*) into v_ids, v_sum, v_n
  from public.commission_entries e
  left join public.invoice_items it on it.id = e.invoice_item_id
  left join public.invoices i on i.id = it.invoice_id
  where e.staff_id = p_staff and e.status = 'accrued' and e.earned_on <= p_to
    and e.branch_id in (select app.accessible_branch_ids())
    and (e.invoice_item_id is null or e.reversal_of is not null or i.balance_paise <= 0);
  if v_n = 0 then raise exception 'Nothing payable up to that date (sales commission is payable once the invoice is fully paid)' using errcode = '23514'; end if;
  if v_sum < 0 then raise exception 'Reversals exceed earnings for this period; nothing to pay' using errcode = '23514'; end if;
  insert into public.commission_payouts (business_id, staff_id, period_to, amount_paise, entries, method, reference, notes, paid_by)
  values (v_business, p_staff, p_to, v_sum, v_n, p_method, nullif(trim(p_reference), ''), nullif(trim(p_notes), ''), app.staff_id())
  returning id into v_id;
  update public.commission_entries set status = 'paid', payout_id = v_id where id = any (v_ids);
  perform app.notify_staff(array[p_staff], 'commission', 'Incentive paid: ₹' || to_char(v_sum / 100.0, 'FM99,99,99,990'), v_n || ' entries up to ' || to_char(p_to, 'DD Mon YYYY'), '/commissions');
  return v_id;
end;
$$;

-- ───────────── RLS ─────────────
revoke all on public.commission_profiles, public.commission_entries, public.commission_payouts, public.staff_targets from anon;
revoke insert, update, delete, truncate on public.commission_entries, public.commission_payouts from authenticated;
revoke delete, truncate on public.commission_profiles, public.staff_targets from authenticated;
grant select on public.commission_entries, public.commission_payouts to authenticated;
grant select, insert, update on public.commission_profiles, public.staff_targets to authenticated;
alter table public.commission_profiles enable row level security;
alter table public.commission_entries enable row level security;
alter table public.commission_payouts enable row level security;
alter table public.staff_targets enable row level security;

create policy commission_profiles_select on public.commission_profiles for select to authenticated
  using (business_id = (select app.staff_business_id()) and ((select app.has_perm('commissions', 'view')) or (select app.has_perm('commissions', 'edit'))));
create policy commission_profiles_insert on public.commission_profiles for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('commissions', 'edit')));
create policy commission_profiles_update on public.commission_profiles for update to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('commissions', 'edit')))
  with check (business_id = (select app.staff_business_id()));
create policy commission_entries_select on public.commission_entries for select to authenticated
  using (staff_id = (select app.staff_id()) or (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('commissions', 'view'))));
create policy commission_payouts_select on public.commission_payouts for select to authenticated
  using (staff_id = (select app.staff_id()) or (business_id = (select app.staff_business_id()) and (select app.has_perm('commissions', 'view'))));
create policy staff_targets_select on public.staff_targets for select to authenticated
  using (staff_id = (select app.staff_id()) or (business_id = (select app.staff_business_id()) and (select app.has_perm('commissions', 'view'))));
create policy staff_targets_insert on public.staff_targets for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('commissions', 'edit')));
create policy staff_targets_update on public.staff_targets for update to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('commissions', 'edit')))
  with check (business_id = (select app.staff_business_id()));

revoke all on function public.recalculate_commissions(date, date), public.record_commission_payout(uuid, date, text, text, text) from public, anon;
grant execute on function public.recalculate_commissions(date, date), public.record_commission_payout(uuid, date, text, text, text) to authenticated;
revoke all on function app.accrue_commission(uuid, uuid, uuid, text, uuid, bigint, bigint, numeric, date, uuid, uuid, text), app.commission_from_item(uuid),
  app.commission_from_treatment(uuid), app.invoice_items_commission(), app.treatment_records_commission(), app.invoice_void_commission() from public, anon, authenticated;
