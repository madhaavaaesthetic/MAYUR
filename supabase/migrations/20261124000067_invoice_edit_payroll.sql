-- 1. Edit an invoice while nothing has been paid on it.
-- 2. Staff salaries on a 30-day cycle (client request, 24 Nov 2026).

-- ═════════════════════════════════════ 1. Invoice edit ═════════════════════════════════════
-- A tax invoice can be corrected (lines, discounts, salesperson, revenue source, notes) only while it is
-- unpaid: no payment, no credit note, no package started from it, no live online-payment link, no
-- incentive already paid out, and its day not closed (super admin excepted). After that the record is
-- fixed and corrections go through a credit note. Every edit needs a reason and keeps the previous
-- version in invoice_revisions; stock taken by product lines is returned and taken again for the new
-- lines; unpaid incentives are recalculated from the new lines.

create table public.invoice_revisions (
  id          uuid primary key default app.uuid7(),
  business_id uuid not null references public.businesses(id),
  branch_id   uuid not null references public.branches(id),
  invoice_id  uuid not null references public.invoices(id),
  revision    integer not null,
  reason      text not null check (length(trim(reason)) between 3 and 500),
  previous    jsonb not null,
  edited_by   uuid references public.staff_profiles(id),
  edited_at   timestamptz not null default now(),
  unique (invoice_id, revision)
);
create index invoice_revisions_invoice_idx on public.invoice_revisions (invoice_id);
alter table public.invoice_revisions enable row level security;
create policy invoice_revisions_select on public.invoice_revisions for select to authenticated
  using ((select app.has_perm('billing', 'view')) and branch_id in (select app.accessible_branch_ids()));
revoke all on public.invoice_revisions from anon, authenticated;
grant select on public.invoice_revisions to authenticated;

create or replace function public.update_invoice(p_invoice uuid, p_header jsonb, p_items jsonb, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.invoices;
  v_staff uuid;
  v_item jsonb;
  v_sort smallint := 0;
  v_rev integer;
  s record;
begin
  select * into inv from public.invoices where id = p_invoice for update;
  if inv.id is null then raise exception 'Invoice not found'; end if;
  v_staff := app.billing_gate(inv.branch_id, 'edit');

  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Say why the bill is being changed' using errcode = '23514';
  end if;
  if inv.status = 'void' then raise exception 'A void invoice can''t be edited' using errcode = '23514'; end if;
  if inv.amount_paid_paise <> 0 or exists (select 1 from public.payments where invoice_id = inv.id and status = 'completed') then
    raise exception 'This bill already has a payment. Issue a credit note instead, or reverse the payment first' using errcode = '23514';
  end if;
  if inv.credited_paise <> 0 or exists (select 1 from public.credit_notes where invoice_id = inv.id) then
    raise exception 'This bill has a credit note, so it can''t be edited' using errcode = '23514';
  end if;
  if exists (select 1 from public.payment_links where invoice_id = inv.id and status in ('created', 'partially_paid')) then
    raise exception 'An online payment link is open for this bill. Cancel it first' using errcode = '23514';
  end if;
  if exists (select 1 from public.package_instances pi join public.invoice_items it on it.id = pi.invoice_item_id where it.invoice_id = inv.id) then
    raise exception 'A package was started from this bill. Void it and bill again instead' using errcode = '23514';
  end if;
  if exists (select 1 from public.commission_entries e join public.invoice_items it on it.id = e.invoice_item_id
             where it.invoice_id = inv.id and e.status = 'paid') then
    raise exception 'Incentives on this bill were already paid out. Issue a credit note instead' using errcode = '23514';
  end if;
  if app.day_closed(inv.branch_id, inv.invoice_date) and not app.is_super_admin() then
    raise exception 'That day is closed; ask a super admin' using errcode = '23514';
  end if;
  if p_header->>'salesperson_id' is not null and not exists (
    select 1 from public.staff_profiles where id = (p_header->>'salesperson_id')::uuid and business_id = inv.business_id) then
    raise exception 'Unknown salesperson';
  end if;
  if length(trim(coalesce(p_header->>'revenue_source', ''))) = 0 then raise exception 'Choose a revenue source' using errcode = '23514'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'An invoice needs at least one line' using errcode = '23514';
  end if;
  if jsonb_array_length(p_items) > 200 then raise exception 'Too many lines'; end if;

  -- Keep the version being replaced.
  v_rev := coalesce((select max(revision) from public.invoice_revisions where invoice_id = inv.id), 0) + 1;
  insert into public.invoice_revisions (business_id, branch_id, invoice_id, revision, reason, previous, edited_by)
  values (inv.business_id, inv.branch_id, inv.id, v_rev, trim(p_reason),
    jsonb_build_object(
      'header', jsonb_build_object('revenue_source', inv.revenue_source, 'salesperson_id', inv.salesperson_id, 'notes', inv.notes,
        'gross_paise', inv.gross_paise, 'discount_paise', inv.discount_paise, 'taxable_paise', inv.taxable_paise,
        'cgst_paise', inv.cgst_paise, 'sgst_paise', inv.sgst_paise, 'igst_paise', inv.igst_paise,
        'round_off_paise', inv.round_off_paise, 'total_paise', inv.total_paise),
      'items', coalesce((select jsonb_agg(to_jsonb(it) order by it.sort) from public.invoice_items it where it.invoice_id = inv.id), '[]'::jsonb)),
    v_staff);

  -- Give back stock the old product lines took (same as voiding).
  for s in select l.batch_id, l.ref_id, sum(l.qty) as qty from public.stock_ledger l
            join public.invoice_items i on i.id = l.ref_id and i.invoice_id = inv.id
           where l.ref_table = 'invoice_items' and l.movement in ('sale', 'sale_return')
           group by l.batch_id, l.ref_id having sum(l.qty) < 0 loop
    perform app.stock_post(s.batch_id, 'sale_return', -s.qty, 'invoice_items', s.ref_id, 'Invoice edited', v_staff);
  end loop;

  -- Unpaid incentives belong to the old lines; the new lines accrue their own.
  delete from public.commission_entries e using public.invoice_items it
   where it.id = e.invoice_item_id and it.invoice_id = inv.id and e.status in ('accrued', 'reversed');
  delete from public.invoice_items where invoice_id = inv.id;

  update public.invoices set
    revenue_source = trim(p_header->>'revenue_source'),
    salesperson_id = (p_header->>'salesperson_id')::uuid,
    notes = nullif(trim(p_header->>'notes'), ''),
    gross_paise = (p_header->>'gross_paise')::bigint,
    discount_paise = (p_header->>'discount_paise')::bigint,
    taxable_paise = (p_header->>'taxable_paise')::bigint,
    cgst_paise = (p_header->>'cgst_paise')::bigint,
    sgst_paise = (p_header->>'sgst_paise')::bigint,
    igst_paise = (p_header->>'igst_paise')::bigint,
    round_off_paise = coalesce((p_header->>'round_off_paise')::integer, 0),
    total_paise = (p_header->>'total_paise')::bigint
  where id = inv.id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sort := v_sort + 1;
    insert into public.invoice_items (invoice_id, sort, kind, ref_id, description, sac_code, qty, rate_paise, discount_label,
      gst_pct, gst_mode, taxable, gross_paise, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise, total_paise, performed_by)
    values (inv.id, v_sort, v_item->>'kind', (v_item->>'ref_id')::uuid, trim(v_item->>'description'), nullif(v_item->>'sac_code', ''),
      (v_item->>'qty')::numeric, (v_item->>'rate_paise')::bigint, nullif(v_item->>'discount_label', ''),
      (v_item->>'gst_pct')::numeric, v_item->>'gst_mode', (v_item->>'taxable')::boolean,
      (v_item->>'gross_paise')::bigint, (v_item->>'discount_paise')::bigint, (v_item->>'taxable_paise')::bigint,
      (v_item->>'cgst_paise')::bigint, (v_item->>'sgst_paise')::bigint, (v_item->>'igst_paise')::bigint,
      (v_item->>'total_paise')::bigint, (v_item->>'performed_by')::uuid);
  end loop;

  select sum(gross_paise) g, sum(discount_paise) d, sum(taxable_paise) t, sum(cgst_paise) c, sum(sgst_paise) sg, sum(igst_paise) i
    into s from public.invoice_items where invoice_id = inv.id;
  if exists (select 1 from public.invoices where id = inv.id and (gross_paise, discount_paise, taxable_paise, cgst_paise, sgst_paise, igst_paise)
             is distinct from (s.g, s.d, s.t, s.c, s.sg, s.i)) then
    raise exception 'Invoice totals don''t match its lines' using errcode = '23514';
  end if;
  if exists (select 1 from public.invoices where id = inv.id and ((inter_state and cgst_paise > 0) or (not inter_state and igst_paise > 0))) then
    raise exception 'Tax type doesn''t match the place of supply' using errcode = '23514';
  end if;

  perform app.notify_patient(inv.patient_id, 'Bill updated · ' || inv.number,
    'Your bill was corrected by the clinic. New total ₹' || to_char((p_header->>'total_paise')::bigint / 100.0, 'FM99,99,99,990.00') || '.', '/p/bills');
  return inv.id;
end;
$$;
revoke all on function public.update_invoice(uuid, jsonb, jsonb, text) from public, anon;
grant execute on function public.update_invoice(uuid, jsonb, jsonb, text) to authenticated;


-- ═════════════════════════════════════ 2. Payroll ═════════════════════════════════════
-- Salary profile per staff member (history kept by effective date). A payroll run covers one branch for
-- exactly 30 days; per-day pay = monthly gross ÷ 30. Unpaid days are suggested from approved unpaid
-- leave plus days with no check-in (only for staff whose attendance is recorded in that period), and
-- can be edited. Runs go draft → finalized (payslips visible to the staff member) → paid.
-- Permission module "payroll": view / edit (salaries, runs, payslip edits) / approve (finalize, pay).
-- Super admin always; Admin / HR ("clinic admin") gets all three below.

create table public.staff_salaries (
  id                      uuid primary key default app.uuid7(),
  business_id             uuid not null references public.businesses(id),
  staff_id                uuid not null references public.staff_profiles(id),
  effective_from          date not null,
  monthly_gross_paise     bigint not null check (monthly_gross_paise between 0 and 100000000000),
  pf_paise                bigint not null default 0 check (pf_paise >= 0),
  esi_paise               bigint not null default 0 check (esi_paise >= 0),
  professional_tax_paise  bigint not null default 0 check (professional_tax_paise >= 0),
  tds_paise               bigint not null default 0 check (tds_paise >= 0),
  pay_method              text not null default 'bank' check (pay_method in ('bank', 'upi', 'cash', 'cheque')),
  bank_name               text check (length(bank_name) <= 80),
  bank_account            text check (bank_account ~ '^[0-9]{6,20}$'),
  bank_ifsc               text check (bank_ifsc ~ '^[A-Z]{4}0[A-Z0-9]{6}$'),
  upi_id                  text check (length(upi_id) <= 80),
  pan                     text check (pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  uan                     text check (uan ~ '^[0-9]{12}$'),
  notes                   text check (length(notes) <= 500),
  created_by              uuid references public.staff_profiles(id),
  created_at              timestamptz not null default now(),
  unique (staff_id, effective_from)
);
create index staff_salaries_staff_idx on public.staff_salaries (staff_id, effective_from desc);

create table public.payroll_runs (
  id            uuid primary key default app.uuid7(),
  business_id   uuid not null references public.businesses(id),
  branch_id     uuid not null references public.branches(id),
  period_start  date not null,
  period_end    date not null,
  pay_date      date,
  status        text not null default 'draft' check (status in ('draft', 'finalized', 'paid')),
  notes         text check (length(notes) <= 500),
  created_by    uuid references public.staff_profiles(id),
  created_at    timestamptz not null default now(),
  finalized_by  uuid references public.staff_profiles(id),
  finalized_at  timestamptz,
  updated_at    timestamptz not null default now(),
  check (period_end = period_start + 29),
  unique (branch_id, period_start)
);
create index payroll_runs_branch_idx on public.payroll_runs (branch_id, period_start desc);

create table public.payslips (
  id                   uuid primary key default app.uuid7(),
  business_id          uuid not null references public.businesses(id),
  branch_id            uuid not null references public.branches(id),
  run_id               uuid not null references public.payroll_runs(id) on delete cascade,
  staff_id             uuid not null references public.staff_profiles(id),
  salary_id            uuid references public.staff_salaries(id),
  monthly_gross_paise  bigint not null,
  employed_days        integer not null check (employed_days between 0 and 30),
  lop_suggested        numeric(4,1) not null default 0,
  lop_days             numeric(4,1) not null default 0 check (lop_days >= 0),
  paid_days            numeric(4,1) not null,
  earned_paise         bigint not null,
  additions            jsonb not null default '[]'::jsonb,
  deductions           jsonb not null default '[]'::jsonb,
  additions_paise      bigint not null default 0,
  deductions_paise     bigint not null default 0,
  net_paise            bigint not null,
  attendance           jsonb not null default '{}'::jsonb,
  notes                text check (length(notes) <= 500),
  status               text not null default 'pending' check (status in ('pending', 'paid')),
  paid_on              date,
  pay_method           text check (pay_method in ('bank', 'upi', 'cash', 'cheque')),
  pay_reference        text check (length(pay_reference) <= 80),
  paid_by              uuid references public.staff_profiles(id),
  updated_at           timestamptz not null default now(),
  check (lop_days <= employed_days),
  unique (run_id, staff_id)
);
create index payslips_staff_idx on public.payslips (staff_id);

alter table public.staff_salaries enable row level security;
alter table public.payroll_runs enable row level security;
alter table public.payslips enable row level security;

create policy staff_salaries_select on public.staff_salaries for select to authenticated using (
  staff_id = (select app.staff_id())
  or ((select app.has_perm('payroll', 'view')) and exists (
    select 1 from public.staff_profiles s where s.id = staff_salaries.staff_id
      and s.business_id = (select app.staff_business_id())
      and (s.home_branch_id in (select app.accessible_branch_ids()) or (select app.is_super_admin())))));
create policy payroll_runs_select on public.payroll_runs for select to authenticated using (
  (select app.has_perm('payroll', 'view')) and branch_id in (select app.accessible_branch_ids()));
create policy payslips_select on public.payslips for select to authenticated using (
  ((select app.has_perm('payroll', 'view')) and branch_id in (select app.accessible_branch_ids()))
  or (staff_id = (select app.staff_id()) and exists (select 1 from public.payroll_runs r where r.id = payslips.run_id and r.status <> 'draft')));

revoke all on public.staff_salaries, public.payroll_runs, public.payslips from anon, authenticated;
grant select on public.staff_salaries, public.payroll_runs, public.payslips to authenticated;

create trigger audit after insert or update or delete on public.staff_salaries for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.payroll_runs for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.payslips for each row execute function app.audit_row();
create trigger payroll_runs_updated_at before update on public.payroll_runs for each row execute function app.set_updated_at();
create trigger payslips_updated_at before update on public.payslips for each row execute function app.set_updated_at();

insert into public.role_permissions (role_key, module, action) values
  ('hr_admin', 'payroll', 'view'), ('hr_admin', 'payroll', 'edit'), ('hr_admin', 'payroll', 'approve')
on conflict do nothing;

-- Gate: permission + the staff member / branch is within the caller's branches.
create or replace function app.payroll_gate(p_branch uuid, p_action text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_staff uuid := app.staff_id();
begin
  if v_staff is null or not coalesce(app.has_perm('payroll', p_action), false)
     or not (app.is_super_admin() or p_branch in (select app.accessible_branch_ids())) then
    raise exception 'You don''t have permission for salaries at this branch' using errcode = '42501';
  end if;
  return v_staff;
end;
$$;
revoke all on function app.payroll_gate(uuid, text) from public, anon, authenticated;

-- Attendance / leave summary and suggested unpaid days for one staff member over a window.
create or replace function app.payroll_attendance(p_staff uuid, p_branch uuid, p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_last date := least(p_to, app.branch_date(p_branch, now()));
  v_tracked boolean;
  v_present int; v_unpaid int; v_paid_leave int; v_off int; v_holiday int; v_absent int := 0;
begin
  if p_from > p_to then
    return jsonb_build_object('tracked', false, 'present', 0, 'paid_leave', 0, 'unpaid_leave', 0, 'off_days', 0, 'holidays', 0, 'absent', 0, 'suggested_lop', 0);
  end if;
  select count(distinct work_date) into v_present from public.staff_attendance
   where staff_id = p_staff and work_date between p_from and p_to and check_in_at is not null;
  v_tracked := v_present > 0;
  select count(*) into v_unpaid from generate_series(p_from, p_to, interval '1 day') d
   where exists (select 1 from public.leave_requests l where l.staff_id = p_staff and l.status = 'approved' and l.kind = 'unpaid' and d::date between l.from_date and l.to_date);
  select count(*) into v_paid_leave from generate_series(p_from, p_to, interval '1 day') d
   where exists (select 1 from public.leave_requests l where l.staff_id = p_staff and l.status = 'approved' and l.kind <> 'unpaid' and d::date between l.from_date and l.to_date);
  select count(distinct date) into v_off from public.staff_off_days where staff_id = p_staff and date between p_from and p_to;
  select count(distinct date) into v_holiday from public.holidays where branch_id = p_branch and date between p_from and p_to;
  if v_tracked and v_last >= p_from then
    select count(*) into v_absent from generate_series(p_from, v_last, interval '1 day') d
     where not exists (select 1 from public.staff_attendance a where a.staff_id = p_staff and a.work_date = d::date and a.check_in_at is not null)
       and not exists (select 1 from public.leave_requests l where l.staff_id = p_staff and l.status = 'approved' and d::date between l.from_date and l.to_date)
       and not exists (select 1 from public.staff_off_days o where o.staff_id = p_staff and o.date = d::date)
       and not exists (select 1 from public.holidays h where h.branch_id = p_branch and h.date = d::date)
       and not exists (select 1 from public.working_hours w where w.branch_id = p_branch and w.weekday = extract(dow from d)::int and w.is_closed);
  end if;
  return jsonb_build_object('tracked', v_tracked, 'present', v_present, 'paid_leave', v_paid_leave, 'unpaid_leave', v_unpaid,
    'off_days', v_off, 'holidays', v_holiday, 'absent', v_absent, 'suggested_lop', v_unpaid + v_absent);
end;
$$;
revoke all on function app.payroll_attendance(uuid, uuid, date, date) from public, anon, authenticated;

-- Recompute a payslip's money from its days and lines.
create or replace function app.payslip_totals(p_slip uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare p public.payslips; v_add bigint; v_ded bigint; v_paid numeric; v_earned bigint;
begin
  select * into p from public.payslips where id = p_slip;
  v_paid := greatest(0, p.employed_days - p.lop_days);
  v_earned := round(p.monthly_gross_paise * v_paid / 30.0);
  select coalesce(sum((x->>'paise')::bigint), 0) into v_add from jsonb_array_elements(p.additions) x;
  select coalesce(sum((x->>'paise')::bigint), 0) into v_ded from jsonb_array_elements(p.deductions) x;
  update public.payslips set paid_days = v_paid, earned_paise = v_earned, additions_paise = v_add, deductions_paise = v_ded,
    net_paise = v_earned + v_add - v_ded where id = p_slip;
end;
$$;
revoke all on function app.payslip_totals(uuid) from public, anon, authenticated;

-- Additions / deductions: [{label, paise}] with sane bounds.
create or replace function app.payroll_lines(p jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare x jsonb; out jsonb := '[]'::jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return out; end if;
  if jsonb_array_length(p) > 20 then raise exception 'Too many lines' using errcode = '23514'; end if;
  for x in select * from jsonb_array_elements(p) loop
    if length(trim(coalesce(x->>'label', ''))) = 0 then raise exception 'Every addition or deduction needs a name' using errcode = '23514'; end if;
    if (x->>'paise') is null or (x->>'paise')::bigint < 0 or (x->>'paise')::bigint > 10000000000 then
      raise exception 'Check the amount for "%"', trim(x->>'label') using errcode = '23514';
    end if;
    out := out || jsonb_build_array(jsonb_build_object('label', left(trim(x->>'label'), 60), 'paise', (x->>'paise')::bigint));
  end loop;
  return out;
end;
$$;

-- Save a staff member's salary profile (new effective date = new row; same date = correction).
create or replace function public.set_staff_salary(p_staff uuid, p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare s public.staff_profiles; v_by uuid; v_id uuid;
begin
  select * into s from public.staff_profiles where id = p_staff;
  if s.id is null or s.business_id is distinct from app.staff_business_id() then raise exception 'Staff member not found'; end if;
  v_by := app.payroll_gate(s.home_branch_id, 'edit');
  if (p->>'effective_from') is null then raise exception 'Set the date this salary starts from' using errcode = '23514'; end if;
  if coalesce((p->>'monthly_gross_paise')::bigint, -1) < 0 then raise exception 'Enter the monthly salary' using errcode = '23514'; end if;
  insert into public.staff_salaries (business_id, staff_id, effective_from, monthly_gross_paise, pf_paise, esi_paise, professional_tax_paise, tds_paise,
    pay_method, bank_name, bank_account, bank_ifsc, upi_id, pan, uan, notes, created_by)
  values (s.business_id, s.id, (p->>'effective_from')::date, (p->>'monthly_gross_paise')::bigint,
    coalesce((p->>'pf_paise')::bigint, 0), coalesce((p->>'esi_paise')::bigint, 0), coalesce((p->>'professional_tax_paise')::bigint, 0), coalesce((p->>'tds_paise')::bigint, 0),
    coalesce(nullif(p->>'pay_method', ''), 'bank'), nullif(trim(p->>'bank_name'), ''), nullif(trim(p->>'bank_account'), ''), nullif(upper(trim(p->>'bank_ifsc')), ''),
    nullif(trim(p->>'upi_id'), ''), nullif(upper(trim(p->>'pan')), ''), nullif(trim(p->>'uan'), ''), nullif(trim(p->>'notes'), ''), v_by)
  on conflict (staff_id, effective_from) do update set
    monthly_gross_paise = excluded.monthly_gross_paise, pf_paise = excluded.pf_paise, esi_paise = excluded.esi_paise,
    professional_tax_paise = excluded.professional_tax_paise, tds_paise = excluded.tds_paise, pay_method = excluded.pay_method,
    bank_name = excluded.bank_name, bank_account = excluded.bank_account, bank_ifsc = excluded.bank_ifsc, upi_id = excluded.upi_id,
    pan = excluded.pan, uan = excluded.uan, notes = excluded.notes, created_by = excluded.created_by
  returning id into v_id;
  return v_id;
end;
$$;

-- Start a 30-day run for a branch: one payslip per staff member (home branch) employed in the window
-- with a salary in force on its last day.
create or replace function public.create_payroll_run(p_branch uuid, p_start date, p_pay_date date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by uuid := app.payroll_gate(p_branch, 'edit');
  v_business uuid;
  v_end date := p_start + 29;
  v_run uuid;
  r record;
  v_from date; v_to date; v_days int; v_att jsonb; v_ded jsonb; v_slip uuid; v_lop numeric;
begin
  select business_id into v_business from public.branches where id = p_branch;
  if p_start is null then raise exception 'Choose the first day of the cycle' using errcode = '23514'; end if;
  if exists (select 1 from public.payroll_runs where branch_id = p_branch and daterange(period_start, period_end, '[]') && daterange(p_start, v_end, '[]')) then
    raise exception 'These dates overlap a payroll cycle that already exists for this branch' using errcode = '23514';
  end if;
  insert into public.payroll_runs (business_id, branch_id, period_start, period_end, pay_date, created_by)
  values (v_business, p_branch, p_start, v_end, p_pay_date, v_by) returning id into v_run;

  for r in
    select s.id as staff_id, s.joined_on, s.left_on, sal.*
      from public.staff_profiles s
      join lateral (select * from public.staff_salaries x where x.staff_id = s.id and x.effective_from <= v_end order by x.effective_from desc limit 1) sal on true
     where s.business_id = v_business and s.home_branch_id = p_branch
       and (s.joined_on is null or s.joined_on <= v_end)
       and (s.left_on is null or s.left_on >= p_start)
       and (s.is_active or s.left_on is not null)
  loop
    v_from := greatest(p_start, coalesce(r.joined_on, p_start));
    v_to := least(v_end, coalesce(r.left_on, v_end));
    v_days := greatest(0, v_to - v_from + 1);
    v_att := app.payroll_attendance(r.staff_id, p_branch, v_from, v_to);
    v_lop := least(v_days, (v_att->>'suggested_lop')::numeric);
    v_ded := '[]'::jsonb;
    if r.pf_paise > 0 then v_ded := v_ded || jsonb_build_array(jsonb_build_object('label', 'Provident fund (PF)', 'paise', r.pf_paise)); end if;
    if r.esi_paise > 0 then v_ded := v_ded || jsonb_build_array(jsonb_build_object('label', 'ESI', 'paise', r.esi_paise)); end if;
    if r.professional_tax_paise > 0 then v_ded := v_ded || jsonb_build_array(jsonb_build_object('label', 'Professional tax', 'paise', r.professional_tax_paise)); end if;
    if r.tds_paise > 0 then v_ded := v_ded || jsonb_build_array(jsonb_build_object('label', 'TDS (income tax)', 'paise', r.tds_paise)); end if;
    insert into public.payslips (business_id, branch_id, run_id, staff_id, salary_id, monthly_gross_paise, employed_days, lop_suggested, lop_days,
      paid_days, earned_paise, deductions, net_paise, attendance)
    values (v_business, p_branch, v_run, r.staff_id, r.id, r.monthly_gross_paise, v_days, (v_att->>'suggested_lop')::numeric, v_lop,
      0, 0, v_ded, 0, v_att || jsonb_build_object('from', v_from, 'to', v_to))
    returning id into v_slip;
    perform app.payslip_totals(v_slip);
  end loop;
  return v_run;
end;
$$;

-- Edit one payslip while its run is a draft.
create or replace function public.update_payslip(p_slip uuid, p jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare s public.payslips; v_lop numeric;
begin
  select * into s from public.payslips where id = p_slip for update;
  if s.id is null then raise exception 'Payslip not found'; end if;
  perform app.payroll_gate(s.branch_id, 'edit');
  if (select status from public.payroll_runs where id = s.run_id) <> 'draft' then
    raise exception 'This payroll is finalised; payslips can''t be changed' using errcode = '23514';
  end if;
  v_lop := coalesce((p->>'lop_days')::numeric, s.lop_days);
  if v_lop < 0 or v_lop > s.employed_days or (v_lop * 2) <> floor(v_lop * 2) then
    raise exception 'Unpaid days must be between 0 and % (half days allowed)', s.employed_days using errcode = '23514';
  end if;
  update public.payslips set lop_days = v_lop,
    additions = case when p ? 'additions' then app.payroll_lines(p->'additions') else additions end,
    deductions = case when p ? 'deductions' then app.payroll_lines(p->'deductions') else deductions end,
    notes = case when p ? 'notes' then nullif(trim(p->>'notes'), '') else notes end
  where id = s.id;
  perform app.payslip_totals(s.id);
end;
$$;

create or replace function public.delete_payroll_run(p_run uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r public.payroll_runs;
begin
  select * into r from public.payroll_runs where id = p_run for update;
  if r.id is null then raise exception 'Payroll not found'; end if;
  perform app.payroll_gate(r.branch_id, 'edit');
  if r.status <> 'draft' then raise exception 'Only a draft payroll can be deleted' using errcode = '23514'; end if;
  delete from public.payroll_runs where id = r.id;
end;
$$;

-- Lock the run; staff can now see their payslips.
create or replace function public.finalize_payroll_run(p_run uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r public.payroll_runs; v_by uuid;
begin
  select * into r from public.payroll_runs where id = p_run for update;
  if r.id is null then raise exception 'Payroll not found'; end if;
  v_by := app.payroll_gate(r.branch_id, 'approve');
  if r.status <> 'draft' then raise exception 'Already finalised' using errcode = '23514'; end if;
  if not exists (select 1 from public.payslips where run_id = r.id) then raise exception 'There are no payslips in this payroll' using errcode = '23514'; end if;
  if exists (select 1 from public.payslips where run_id = r.id and net_paise < 0) then
    raise exception 'A payslip has deductions larger than the pay; fix it first' using errcode = '23514';
  end if;
  update public.payroll_runs set status = 'finalized', finalized_by = v_by, finalized_at = now() where id = r.id;
  perform app.notify_staff((select array_agg(staff_id) from public.payslips where run_id = r.id), 'system',
    'Payslip ready · ' || to_char(r.period_start, 'DD Mon') || ' – ' || to_char(r.period_end, 'DD Mon YYYY'),
    'Your payslip for this pay cycle is ready.', '/account/payslips');
end;
$$;

-- Record salary paid: one payslip, or every pending payslip of the run when p_slip is null.
create or replace function public.pay_payslips(p_run uuid, p_slip uuid, p_paid_on date, p_method text, p_reference text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare r public.payroll_runs; v_by uuid; v_n integer; v_ids uuid[];
begin
  select * into r from public.payroll_runs where id = p_run for update;
  if r.id is null then raise exception 'Payroll not found'; end if;
  v_by := app.payroll_gate(r.branch_id, 'approve');
  if r.status = 'draft' then raise exception 'Finalise the payroll before paying' using errcode = '23514'; end if;
  if p_paid_on is null or p_paid_on > app.branch_date(r.branch_id, now()) then raise exception 'Enter the date it was paid' using errcode = '23514'; end if;
  if p_method not in ('bank', 'upi', 'cash', 'cheque') then raise exception 'Choose how it was paid' using errcode = '23514'; end if;
  if p_method in ('bank', 'upi', 'cheque') and length(trim(coalesce(p_reference, ''))) < 3 then
    raise exception 'Enter the transaction / cheque reference' using errcode = '23514';
  end if;
  with upd as (
    update public.payslips set status = 'paid', paid_on = p_paid_on, pay_method = p_method, pay_reference = nullif(trim(p_reference), ''), paid_by = v_by
     where run_id = r.id and status = 'pending' and (p_slip is null or id = p_slip)
     returning staff_id)
  select count(*), array_agg(staff_id) into v_n, v_ids from upd;
  if v_n = 0 then raise exception 'Nothing left to pay' using errcode = '23514'; end if;
  if not exists (select 1 from public.payslips where run_id = r.id and status = 'pending') then
    update public.payroll_runs set status = 'paid' where id = r.id;
  end if;
  perform app.notify_staff(v_ids, 'system', 'Salary paid', 'Your salary for ' || to_char(r.period_start, 'DD Mon') || ' – ' || to_char(r.period_end, 'DD Mon YYYY') || ' has been paid.', '/account/payslips');
  return v_n;
end;
$$;

revoke all on function public.set_staff_salary(uuid, jsonb), public.create_payroll_run(uuid, date, date), public.update_payslip(uuid, jsonb),
  public.delete_payroll_run(uuid), public.finalize_payroll_run(uuid), public.pay_payslips(uuid, uuid, date, text, text) from public, anon;
grant execute on function public.set_staff_salary(uuid, jsonb), public.create_payroll_run(uuid, date, date), public.update_payslip(uuid, jsonb),
  public.delete_payroll_run(uuid), public.finalize_payroll_run(uuid), public.pay_payslips(uuid, uuid, date, text, text) to authenticated;
