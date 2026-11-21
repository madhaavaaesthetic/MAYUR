-- 050 · M6 growth layer part 1 (PRD §6.6 "AIQ"; plan §4 "012"): enquiry pipeline, observation log,
-- versioned quotations, doctor → counsellor forwarding. SOP 6.2 enquiry workflow: receive → understand
-- requirement → share approved information → schedule consultation → record details → follow-up.

create table public.enquiries (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  branch_id        uuid not null references public.branches (id),
  patient_id       uuid references public.patients (id),
  name             text not null check (length(trim(name)) > 0),
  phone            text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  email            text,
  source           text not null check (source in ('walk_in', 'call', 'whatsapp', 'instagram', 'facebook', 'google', 'website', 'referral', 'doctor', 'other')),
  interest         text not null check (length(trim(interest)) > 0),
  service_ids      uuid[] not null default '{}',
  status           text not null default 'new' check (status in ('new', 'contacted', 'consulted', 'quoted', 'negotiation', 'won', 'lost')),
  lost_reason      text,
  counsellor_id    uuid references public.staff_profiles (id),
  next_follow_up   date,
  notes            text,
  consultation_id  uuid references public.consultations (id),
  created_by       uuid references public.staff_profiles (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  closed_at        timestamptz,
  check (status <> 'lost' or length(trim(coalesce(lost_reason, ''))) > 0)
);
create index enquiries_branch_idx on public.enquiries (branch_id, status, created_at desc);
create index enquiries_business_idx on public.enquiries (business_id);
create index enquiries_patient_idx on public.enquiries (patient_id);
create index enquiries_counsellor_idx on public.enquiries (counsellor_id, next_follow_up);
create index enquiries_consultation_idx on public.enquiries (consultation_id);
create index enquiries_created_by_idx on public.enquiries (created_by);
create index enquiries_phone_idx on public.enquiries (phone);
create trigger enquiries_updated_at before update on public.enquiries for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.enquiries for each row execute function app.audit_row();

create table public.enquiry_activities (
  id           uuid primary key default app.uuid7(),
  enquiry_id   uuid not null references public.enquiries (id),
  kind         text not null check (kind in ('note', 'call', 'visit', 'message', 'status', 'quotation')),
  text         text not null check (length(trim(text)) > 0),
  by_staff_id  uuid references public.staff_profiles (id),
  at           timestamptz not null default now()
);
create index enquiry_activities_enquiry_idx on public.enquiry_activities (enquiry_id, at desc);
create index enquiry_activities_by_idx on public.enquiry_activities (by_staff_id);

create or replace function app.enquiry_status_log()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.enquiry_activities (enquiry_id, kind, text, by_staff_id) values (new.id, 'status', 'Enquiry received (' || replace(new.source, '_', ' ') || ')', app.staff_id());
    if new.counsellor_id is not null and new.counsellor_id is distinct from app.staff_id() then
      perform app.notify_staff(array[new.counsellor_id], 'enquiry', 'New enquiry: ' || new.name, left(new.interest, 140), '/enquiries/' || new.id);
    end if;
  elsif new.status is distinct from old.status then
    insert into public.enquiry_activities (enquiry_id, kind, text, by_staff_id)
    values (new.id, 'status', 'Status: ' || old.status || ' → ' || new.status || coalesce(' (' || nullif(trim(new.lost_reason), '') || ')', ''), app.staff_id());
    new.closed_at := case when new.status in ('won', 'lost') then now() end;
  end if;
  if tg_op = 'UPDATE' and new.counsellor_id is distinct from old.counsellor_id and new.counsellor_id is not null and new.counsellor_id is distinct from app.staff_id() then
    perform app.notify_staff(array[new.counsellor_id], 'enquiry', 'Enquiry assigned to you: ' || new.name, left(new.interest, 140), '/enquiries/' || new.id);
  end if;
  return new;
end;
$$;
create trigger enquiries_status_log_ins after insert on public.enquiries for each row execute function app.enquiry_status_log();
create trigger enquiries_status_log_upd before update on public.enquiries for each row execute function app.enquiry_status_log();

-- ───────────── Quotations ─────────────
create table public.quotations (
  id                    uuid primary key default app.uuid7(),
  business_id           uuid not null references public.businesses (id),
  branch_id             uuid not null references public.branches (id),
  enquiry_id            uuid references public.enquiries (id),
  patient_id            uuid references public.patients (id),
  number                text not null,
  version               integer not null default 1,
  title                 text not null check (length(trim(title)) > 0),
  -- [{kind: service|package|product|other, ref_id, description, sessions, qty, rate_paise, discount_pct, gst_pct}]
  items                 jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 60),
  gross_paise           bigint not null default 0,
  discount_paise        bigint not null default 0,
  total_paise           bigint not null default 0,
  valid_till            date not null,
  notes                 text,
  status                text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'rejected', 'superseded', 'converted')),
  converted_invoice_id  uuid references public.invoices (id),
  created_by            uuid references public.staff_profiles (id),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (enquiry_id is not null or patient_id is not null),
  unique (number, version)
);
create index quotations_branch_idx on public.quotations (branch_id, created_at desc);
create index quotations_business_idx on public.quotations (business_id);
create index quotations_enquiry_idx on public.quotations (enquiry_id);
create index quotations_patient_idx on public.quotations (patient_id);
create index quotations_invoice_idx on public.quotations (converted_invoice_id);
create index quotations_created_by_idx on public.quotations (created_by);
create trigger quotations_updated_at before update on public.quotations for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.quotations for each row execute function app.audit_row();

create table public.quotation_series (branch_id uuid not null references public.branches (id), fy text not null, next_no integer not null default 1, primary key (branch_id, fy));

/**
 * Saves a quotation. p_quotation null = new (Q number); p_new_version = copy as the next version and mark
 * the old one superseded. Only drafts are edited in place. Totals are computed here.
 */
create or replace function public.save_quotation(p_quotation uuid, p_new_version boolean, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_branch uuid := (p->>'branch_id')::uuid;
  v_business uuid;
  q public.quotations;
  v_id uuid;
  v_gross bigint := 0;
  v_disc bigint := 0;
  i jsonb;
  v_line bigint;
  v_fy text;
  v_no integer;
  v_number text;
begin
  if not app.has_perm('enquiries', 'create') then raise exception 'You can''t prepare quotations' using errcode = '42501'; end if;
  if v_branch not in (select app.accessible_branch_ids()) then raise exception 'You don''t work at that branch' using errcode = '42501'; end if;
  select business_id into v_business from public.branches where id = v_branch;
  if p_quotation is null and (p->>'enquiry_id') is not null and not exists (select 1 from public.enquiries where id = (p->>'enquiry_id')::uuid and branch_id = v_branch) then
    raise exception 'Enquiry not found at this branch';
  end if;
  if p_quotation is null and (p->>'patient_id') is not null and not exists (select 1 from public.patients where id = (p->>'patient_id')::uuid and business_id = v_business) then
    raise exception 'Patient not found';
  end if;
  if (p->>'valid_till') is null then raise exception 'Set a valid-till date' using errcode = '23514'; end if;
  if jsonb_typeof(p->'items') <> 'array' or jsonb_array_length(p->'items') = 0 then raise exception 'Add at least one item' using errcode = '23514'; end if;
  for i in select * from jsonb_array_elements(p->'items') loop
    if coalesce((i->>'discount_pct')::numeric, 0) < 0 or coalesce((i->>'discount_pct')::numeric, 0) > 100 then raise exception 'Discount must be 0–100%%' using errcode = '23514'; end if;
    v_line := round(coalesce((i->>'qty')::numeric, 1) * coalesce((i->>'rate_paise')::bigint, 0));
    v_gross := v_gross + v_line;
    v_disc := v_disc + round(v_line * coalesce((i->>'discount_pct')::numeric, 0) / 100);
  end loop;

  if p_quotation is not null then
    select * into q from public.quotations where id = p_quotation for update;
    if q.id is null or q.business_id <> v_business then raise exception 'Quotation not found'; end if;
    if not p_new_version then
      if q.status <> 'draft' then raise exception 'Only drafts can be edited; save a new version instead' using errcode = '23514'; end if;
      update public.quotations set title = trim(p->>'title'), items = p->'items', gross_paise = v_gross, discount_paise = v_disc, total_paise = v_gross - v_disc,
        valid_till = (p->>'valid_till')::date, notes = nullif(trim(p->>'notes'), '') where id = q.id;
      return q.id;
    end if;
    update public.quotations set status = 'superseded' where id = q.id and status in ('draft', 'sent');
    insert into public.quotations (business_id, branch_id, enquiry_id, patient_id, number, version, title, items, gross_paise, discount_paise, total_paise, valid_till, notes, created_by)
    values (q.business_id, q.branch_id, q.enquiry_id, q.patient_id, q.number, (select max(version) + 1 from public.quotations where number = q.number), trim(p->>'title'), p->'items',
      v_gross, v_disc, v_gross - v_disc, (p->>'valid_till')::date, nullif(trim(p->>'notes'), ''), app.staff_id())
    returning id into v_id;
  else
    v_fy := app.fy_label(app.branch_date(v_branch, now()));
    insert into public.quotation_series (branch_id, fy) values (v_branch, v_fy) on conflict do nothing;
    update public.quotation_series set next_no = next_no + 1 where branch_id = v_branch and fy = v_fy returning next_no - 1 into v_no;
    v_number := (select code from public.branches where id = v_branch) || '/Q/' || v_fy || '/' || lpad(v_no::text, 4, '0');
    insert into public.quotations (business_id, branch_id, enquiry_id, patient_id, number, title, items, gross_paise, discount_paise, total_paise, valid_till, notes, created_by)
    values (v_business, v_branch, (p->>'enquiry_id')::uuid, (p->>'patient_id')::uuid, v_number, trim(p->>'title'), p->'items', v_gross, v_disc, v_gross - v_disc,
      (p->>'valid_till')::date, nullif(trim(p->>'notes'), ''), app.staff_id())
    returning id into v_id;
  end if;
  select * into q from public.quotations where id = v_id;
  if q.enquiry_id is not null then
    insert into public.enquiry_activities (enquiry_id, kind, text, by_staff_id) values (q.enquiry_id, 'quotation', 'Quotation ' || q.number || ' v' || q.version || ' · ₹' || to_char(q.total_paise / 100.0, 'FM99,99,99,990'), app.staff_id());
    update public.enquiries set status = 'quoted' where id = q.enquiry_id and status in ('new', 'contacted', 'consulted');
  end if;
  return v_id;
end;
$$;

create or replace function public.set_quotation_status(p_quotation uuid, p_status text, p_invoice uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  q public.quotations;
begin
  select * into q from public.quotations where id = p_quotation for update;
  if q.id is null or q.branch_id not in (select app.accessible_branch_ids()) then raise exception 'Quotation not found'; end if;
  if not app.has_perm('enquiries', 'edit') and not app.has_perm('billing', 'create') then raise exception 'You can''t change quotations' using errcode = '42501'; end if;
  if p_status not in ('sent', 'accepted', 'rejected', 'converted', 'draft') then raise exception 'Unknown status'; end if;
  if q.status in ('superseded', 'converted') then raise exception 'This quotation is %', q.status using errcode = '23514'; end if;
  update public.quotations set status = p_status, converted_invoice_id = coalesce(p_invoice, converted_invoice_id) where id = q.id;
  if q.enquiry_id is not null then
    insert into public.enquiry_activities (enquiry_id, kind, text, by_staff_id) values (q.enquiry_id, 'quotation', 'Quotation ' || q.number || ' v' || q.version || ' ' || p_status, app.staff_id());
    if p_status in ('accepted', 'converted') then update public.enquiries set status = 'won' where id = q.enquiry_id and status not in ('won', 'lost'); end if;
    if p_status = 'sent' then update public.enquiries set status = 'negotiation' where id = q.enquiry_id and status = 'quoted'; end if;
  end if;
end;
$$;

-- ───────────── RLS ─────────────
revoke all on public.enquiries, public.enquiry_activities, public.quotations, public.quotation_series from anon;
revoke all on public.quotation_series from authenticated;
revoke delete, truncate on public.enquiries from authenticated;
revoke update, delete, truncate on public.enquiry_activities from authenticated;
revoke insert, update, delete, truncate on public.quotations from authenticated;
grant select, insert, update on public.enquiries to authenticated;
grant select, insert on public.enquiry_activities to authenticated;
grant select on public.quotations to authenticated;
alter table public.enquiries enable row level security;
alter table public.enquiry_activities enable row level security;
alter table public.quotations enable row level security;
alter table public.quotation_series enable row level security;

create policy enquiries_select on public.enquiries for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('enquiries', 'view')));
create policy enquiries_insert on public.enquiries for insert to authenticated
  with check (branch_id in (select app.accessible_branch_ids()) and business_id = (select app.staff_business_id()) and (select app.has_perm('enquiries', 'create')));
create policy enquiries_update on public.enquiries for update to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('enquiries', 'edit')))
  with check (branch_id in (select app.accessible_branch_ids()) and business_id = (select app.staff_business_id()));
create policy enquiry_activities_select on public.enquiry_activities for select to authenticated using (exists (select 1 from public.enquiries e where e.id = enquiry_id));
create policy enquiry_activities_insert on public.enquiry_activities for insert to authenticated
  with check (by_staff_id = (select app.staff_id()) and kind in ('note', 'call', 'visit', 'message') and exists (select 1 from public.enquiries e where e.id = enquiry_id) and (select app.has_perm('enquiries', 'edit')));
create policy quotations_select on public.quotations for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and ((select app.has_perm('enquiries', 'view')) or (select app.has_perm('billing', 'view'))));

revoke all on function public.save_quotation(uuid, boolean, jsonb), public.set_quotation_status(uuid, text, uuid) from public, anon;
grant execute on function public.save_quotation(uuid, boolean, jsonb), public.set_quotation_status(uuid, text, uuid) to authenticated;
revoke all on function app.enquiry_status_log() from public, anon, authenticated;

-- Daily branch report: real enquiries (plus web holds) and conversions.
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
    'enquiries', (select count(*) from public.enquiries where branch_id = p_branch and app.branch_date(p_branch, created_at) = p_day)
               + (select count(*) from public.appointments where branch_id = p_branch and app.branch_date(p_branch, created_at) = p_day and patient_id is null),
    'enquiries_won', (select count(*) from public.enquiries where branch_id = p_branch and status = 'won' and app.branch_date(p_branch, closed_at) = p_day),
    'enquiries_lost', (select count(*) from public.enquiries where branch_id = p_branch and status = 'lost' and app.branch_date(p_branch, closed_at) = p_day),
    'new_patients', (select count(*) from public.patients where registered_branch_id = p_branch and app.branch_date(p_branch, created_at) = p_day),
    'conversions', (select count(*) from public.invoices where branch_id = p_branch and invoice_date = p_day and status <> 'void'
                     and exists (select 1 from public.invoice_items it where it.invoice_id = invoices.id and it.kind in ('package', 'service'))),
    'collections_paise', (select coalesce(sum(amount_paise), 0) from public.payments where branch_id = p_branch and status = 'completed' and app.branch_date(p_branch, received_at) = p_day),
    'invoiced_paise', (select coalesce(sum(total_paise), 0) from public.invoices where branch_id = p_branch and status <> 'void' and invoice_date = p_day),
    'follow_ups_pending', (select count(*) from public.care_tasks where branch_id = p_branch and kind = 'follow_up' and status in ('open', 'in_progress'))
                        + (select count(*) from public.enquiries where branch_id = p_branch and status not in ('won', 'lost') and next_follow_up <= p_day),
    'follow_ups_done', (select count(*) from public.care_tasks where branch_id = p_branch and kind = 'follow_up' and status = 'done' and app.branch_date(p_branch, completed_at) = p_day),
    'complaints', (select count(*) from public.complaints where branch_id = p_branch and app.branch_date(p_branch, created_at) = p_day),
    'incidents', (select count(*) from public.incidents where branch_id = p_branch and app.branch_date(p_branch, occurred_at) = p_day),
    'feedback_avg', (select round(avg(rating), 1) from public.patient_feedback where branch_id = p_branch and app.branch_date(p_branch, created_at) = p_day));
end;
$$;
