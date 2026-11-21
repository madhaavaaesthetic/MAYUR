-- 047 · SOP compliance S5 — finance & MIS (Accountant SOP 7.2–7.3, Center Head SOP 10, 13).
-- "Every service must be billed": unbilled completed visits are listed and must be billed or waived.
-- Daily financial closure: cash counted vs system, digital payments verified, discounts/refunds,
-- package sales & utilisation, pending payments, cash handover — required before the day closes;
-- discrepancies alert management. The Daily Branch Performance Report goes to Central Management at close.

create table public.billing_waivers (
  appointment_id  uuid primary key references public.appointments (id),
  business_id     uuid not null references public.businesses (id),
  branch_id       uuid not null references public.branches (id),
  reason          text not null check (length(trim(reason)) >= 5),
  waived_by       uuid not null references public.staff_profiles (id),
  created_at      timestamptz not null default now()
);
create index billing_waivers_branch_idx on public.billing_waivers (branch_id);
create index billing_waivers_business_idx on public.billing_waivers (business_id);
create index billing_waivers_by_idx on public.billing_waivers (waived_by);

/** Completed visits with services that have no invoice, no package session and no recorded waiver. */
create view public.unbilled_visits with (security_invoker = true) as
select a.id, a.business_id, a.branch_id, a.patient_id, a.type, a.starts_at, app.branch_date(a.branch_id, a.starts_at) as visit_date
  from public.appointments a
 where a.status = 'completed' and a.patient_id is not null
   and exists (select 1 from public.appointment_services s where s.appointment_id = a.id)
   and not exists (select 1 from public.invoices i where i.appointment_id = a.id and i.status <> 'void')
   and not exists (select 1 from public.package_instance_sessions ps where ps.appointment_id = a.id)
   and not exists (select 1 from public.billing_waivers w where w.appointment_id = a.id);

create or replace function public.waive_billing(p_appointment uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a public.appointments;
begin
  select * into a from public.appointments where id = p_appointment;
  if a.id is null then raise exception 'Appointment not found'; end if;
  perform app.billing_gate(a.branch_id, 'approve');
  if coalesce(trim(p_reason), '') = '' or length(trim(p_reason)) < 5 then raise exception 'Give the reason this visit is not billed (e.g. free review per package terms)' using errcode = '23514'; end if;
  insert into public.billing_waivers (appointment_id, business_id, branch_id, reason, waived_by)
  values (a.id, a.business_id, a.branch_id, trim(p_reason), app.staff_id())
  on conflict (appointment_id) do update set reason = excluded.reason, waived_by = excluded.waived_by, created_at = now();
end;
$$;

create table public.day_close_checks (
  branch_id                 uuid not null references public.branches (id),
  day                       date not null,
  business_id               uuid not null references public.businesses (id),
  cash_expected_paise       bigint not null,
  cash_counted_paise        bigint not null check (cash_counted_paise >= 0),
  difference_paise          bigint generated always as (cash_counted_paise - cash_expected_paise) stored,
  digital_verified          boolean not null,
  invoices_reviewed         boolean not null,
  discounts_refunds_reviewed boolean not null,
  packages_reviewed         boolean not null,
  pending_reviewed          boolean not null,
  cash_handed_to            text not null check (length(trim(cash_handed_to)) > 0),
  discrepancy_note          text,
  summary                   jsonb not null,
  prepared_by               uuid not null references public.staff_profiles (id),
  prepared_at               timestamptz not null default now(),
  primary key (branch_id, day),
  check (cash_counted_paise = cash_expected_paise or length(trim(coalesce(discrepancy_note, ''))) > 0),
  check (digital_verified and invoices_reviewed and discounts_refunds_reviewed and packages_reviewed and pending_reviewed)
);
create index day_close_checks_business_idx on public.day_close_checks (business_id);
create index day_close_checks_prepared_by_idx on public.day_close_checks (prepared_by);

/** Figures the closer verifies (SOP 7.3): what the system says for the day. */
create or replace function public.day_close_figures(p_branch uuid, p_day date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_perm('billing', 'view') or p_branch not in (select app.accessible_branch_ids()) then raise exception 'No access' using errcode = '42501'; end if;
  return jsonb_build_object(
    'by_method', coalesce((select jsonb_object_agg(method, total) from (
        select s.method, sum(s.amount_paise) total from public.payments p join public.payment_splits s on s.payment_id = p.id
         where p.branch_id = p_branch and p.status = 'completed' and app.branch_date(p_branch, p.received_at) = p_day group by s.method) m), '{}'::jsonb),
    'digital_without_ref', (select count(*) from public.payments p join public.payment_splits s on s.payment_id = p.id
         where p.branch_id = p_branch and p.status = 'completed' and app.branch_date(p_branch, p.received_at) = p_day
           and s.method in ('upi', 'card', 'bank') and coalesce(trim(s.txn_ref), '') = ''),
    'invoices', (select count(*) from public.invoices where branch_id = p_branch and status <> 'void' and invoice_date = p_day),
    'invoiced_paise', (select coalesce(sum(total_paise), 0) from public.invoices where branch_id = p_branch and status <> 'void' and invoice_date = p_day),
    'discount_paise', (select coalesce(sum(discount_paise), 0) from public.invoices where branch_id = p_branch and status <> 'void' and invoice_date = p_day),
    'voided', (select count(*) from public.invoices where branch_id = p_branch and status = 'void' and invoice_date = p_day),
    'credit_notes_paise', (select coalesce(sum(amount_paise), 0) from public.credit_notes where branch_id = p_branch and note_date = p_day),
    'reversed_payments', (select count(*) from public.payments where branch_id = p_branch and status = 'reversed' and app.branch_date(p_branch, received_at) = p_day),
    'package_sales_paise', (select coalesce(sum(it.total_paise), 0) from public.invoice_items it join public.invoices i on i.id = it.invoice_id
         where i.branch_id = p_branch and i.status <> 'void' and i.invoice_date = p_day and it.kind = 'package'),
    'sessions_done', (select count(*) from public.package_instance_sessions ps join public.package_instances pi on pi.id = ps.instance_id
         where pi.branch_id = p_branch and ps.status = 'completed' and app.branch_date(p_branch, ps.completed_at) = p_day),
    'pending_paise', (select coalesce(sum(balance_paise), 0) from public.invoices where branch_id = p_branch and status in ('unpaid', 'partial') and invoice_date = p_day),
    'unbilled_visits', (select count(*) from public.unbilled_visits where branch_id = p_branch and visit_date = p_day));
end;
$$;

/** Daily financial closure (SOP 7.3). Required before close_day. A cash difference needs a note and alerts management. */
create or replace function public.prepare_day_close(p_branch uuid, p_day date, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := app.billing_gate(p_branch, 'edit');
  v_fig jsonb := public.day_close_figures(p_branch, p_day);
  v_cash bigint := coalesce((v_fig->'by_method'->>'cash')::bigint, 0);
  v_counted bigint := (p->>'cash_counted_paise')::bigint;
begin
  if app.day_closed(p_branch, p_day) then raise exception 'That day is already closed' using errcode = '23514'; end if;
  if (v_fig->>'unbilled_visits')::int > 0 then
    raise exception '% completed visit(s) on this day are not billed. Bill them or record why not (Every service must be billed).', v_fig->>'unbilled_visits' using errcode = '23514';
  end if;
  if (v_fig->>'digital_without_ref')::int > 0 then
    raise exception '% UPI / card / bank payment(s) have no transaction reference', v_fig->>'digital_without_ref' using errcode = '23514';
  end if;
  insert into public.day_close_checks (branch_id, day, business_id, cash_expected_paise, cash_counted_paise, digital_verified, invoices_reviewed,
    discounts_refunds_reviewed, packages_reviewed, pending_reviewed, cash_handed_to, discrepancy_note, summary, prepared_by)
  values (p_branch, p_day, (select business_id from public.branches where id = p_branch), v_cash, v_counted,
    coalesce((p->>'digital_verified')::boolean, false), coalesce((p->>'invoices_reviewed')::boolean, false), coalesce((p->>'discounts_refunds_reviewed')::boolean, false),
    coalesce((p->>'packages_reviewed')::boolean, false), coalesce((p->>'pending_reviewed')::boolean, false), trim(coalesce(p->>'cash_handed_to', '')),
    nullif(trim(p->>'discrepancy_note'), ''), v_fig, v_staff)
  on conflict (branch_id, day) do update set cash_expected_paise = excluded.cash_expected_paise, cash_counted_paise = excluded.cash_counted_paise,
    digital_verified = excluded.digital_verified, invoices_reviewed = excluded.invoices_reviewed, discounts_refunds_reviewed = excluded.discounts_refunds_reviewed,
    packages_reviewed = excluded.packages_reviewed, pending_reviewed = excluded.pending_reviewed, cash_handed_to = excluded.cash_handed_to,
    discrepancy_note = excluded.discrepancy_note, summary = excluded.summary, prepared_by = excluded.prepared_by, prepared_at = now();
  if v_counted <> v_cash then
    perform app.notify_staff(app.staff_in_role(p_branch, 'branch_manager')
      || (select coalesce(array_agg(id), '{}') from public.staff_profiles where business_id = (select business_id from public.branches where id = p_branch) and role_key = 'super_admin' and is_active),
      'finance', 'Cash discrepancy ' || to_char(p_day, 'DD Mon') || ': ₹' || to_char((v_counted - v_cash) / 100.0, 'FM999,999,990.00'),
      coalesce(trim(p->>'discrepancy_note'), ''), '/billing?tab=collection');
  end if;
end;
$$;

create or replace function app.day_close_finance_gate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.day_close_checks where branch_id = new.branch_id and day = new.day) then
    raise exception 'Complete the daily financial closure (cash count, digital payments, discounts/refunds, packages, pending, cash handover) first' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger day_closures_finance_gate before insert on public.day_closures for each row execute function app.day_close_finance_gate();

/** Daily Branch Performance Report (SOP 13.1). Enquiry figures use appointment holds until the M6 enquiry pipeline exists. */
create or replace function public.daily_branch_report(p_branch uuid, p_day date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_branch not in (select app.accessible_branch_ids()) or not (app.has_perm('reports', 'view') or app.has_perm('operations', 'approve')) then
    raise exception 'No access' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'footfall', (select count(distinct patient_id) from public.appointments where branch_id = p_branch and app.branch_date(p_branch, starts_at) = p_day
                  and status in ('checked_in', 'engaged', 'completed')),
    'consultations', (select count(*) from public.consultations c join public.appointments a on a.id = c.appointment_id
                       where a.branch_id = p_branch and app.branch_date(p_branch, a.starts_at) = p_day),
    'treatments', (select count(*) from public.treatment_records where branch_id = p_branch and app.branch_date(p_branch, performed_at) = p_day),
    'enquiries', (select count(*) from public.appointments where branch_id = p_branch and app.branch_date(p_branch, created_at) = p_day
                   and (patient_id is null or status in ('tentative', 'draft') or source in ('website', 'phone', 'whatsapp'))),
    'new_patients', (select count(*) from public.patients where registered_branch_id = p_branch and app.branch_date(p_branch, created_at) = p_day),
    'conversions', (select count(*) from public.invoices where branch_id = p_branch and invoice_date = p_day and status <> 'void'
                     and exists (select 1 from public.invoice_items it where it.invoice_id = invoices.id and it.kind in ('package', 'service'))),
    'collections_paise', (select coalesce(sum(amount_paise), 0) from public.payments where branch_id = p_branch and status = 'completed' and app.branch_date(p_branch, received_at) = p_day),
    'invoiced_paise', (select coalesce(sum(total_paise), 0) from public.invoices where branch_id = p_branch and status <> 'void' and invoice_date = p_day),
    'follow_ups_pending', (select count(*) from public.care_tasks where branch_id = p_branch and kind = 'follow_up' and status in ('open', 'in_progress')),
    'follow_ups_done', (select count(*) from public.care_tasks where branch_id = p_branch and kind = 'follow_up' and status = 'done' and app.branch_date(p_branch, completed_at) = p_day),
    'complaints', (select count(*) from public.complaints where branch_id = p_branch and app.branch_date(p_branch, created_at) = p_day),
    'incidents', (select count(*) from public.incidents where branch_id = p_branch and app.branch_date(p_branch, occurred_at) = p_day),
    'feedback_avg', (select round(avg(rating), 1) from public.patient_feedback where branch_id = p_branch and app.branch_date(p_branch, created_at) = p_day));
end;
$$;

-- At day close the report is sent to Central Management (super admins) in-app.
create or replace function app.day_close_report_notify()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform app.notify_staff((select coalesce(array_agg(id), '{}') from public.staff_profiles s join public.branches b on b.business_id = s.business_id
                            where b.id = new.branch_id and s.role_key = 'super_admin' and s.is_active),
    'report', 'Daily branch report · ' || (select code from public.branches where id = new.branch_id) || ' · ' || to_char(new.day, 'DD Mon'),
    'Collected ₹' || to_char(coalesce((new.totals->>'collected_paise')::bigint, 0) / 100.0, 'FM99,99,99,990'), '/reports/daily?branch=' || new.branch_id || '&date=' || new.day);
  return new;
end;
$$;
create trigger day_closures_report_notify after insert on public.day_closures for each row execute function app.day_close_report_notify();

revoke all on public.billing_waivers, public.day_close_checks, public.unbilled_visits from anon;
revoke insert, update, delete, truncate on public.billing_waivers, public.day_close_checks from authenticated;
grant select on public.billing_waivers, public.day_close_checks, public.unbilled_visits to authenticated;
alter table public.billing_waivers enable row level security;
alter table public.day_close_checks enable row level security;
create policy billing_waivers_select on public.billing_waivers for select to authenticated using (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('billing', 'view')));
create policy day_close_checks_select on public.day_close_checks for select to authenticated using (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('billing', 'view')));

revoke all on function public.waive_billing(uuid, text), public.day_close_figures(uuid, date), public.prepare_day_close(uuid, date, jsonb),
  public.daily_branch_report(uuid, date) from public, anon;
grant execute on function public.waive_billing(uuid, text), public.day_close_figures(uuid, date), public.prepare_day_close(uuid, date, jsonb),
  public.daily_branch_report(uuid, date) to authenticated;
revoke all on function app.day_close_finance_gate(), app.day_close_report_notify() from public, anon, authenticated;
