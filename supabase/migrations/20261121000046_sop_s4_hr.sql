-- 046 · SOP compliance S4 — HR (Admin/HR SOP; staff rules §1, §3, §4, §7, §11, §14; SOP 9, 17, 18).

insert into public.role_permissions (role_key, module, action)
select r, 'hr', 'view' from unnest(array['doctor', 'technician', 'therapist', 'front_desk', 'counsellor', 'pharmacist', 'accountant']) r
on conflict do nothing;

alter table public.staff_profiles add column reports_to uuid references public.staff_profiles (id);
alter table public.staff_profiles add column employee_code text;
alter table public.staff_profiles add column joined_on date;
alter table public.staff_profiles add column left_on date;
create index staff_profiles_reports_to_idx on public.staff_profiles (reports_to);

insert into public.settings (business_id, branch_id, key, value)
select id, null, k, v from public.businesses,
  (values ('hr.report_minutes_before_opening', '10'::jsonb), ('hr.grace_minutes', '5'::jsonb), ('hr.late_alert_count_30d', '3'::jsonb),
          ('hr.planned_leave_notice_days', '3'::jsonb), ('hr.equipment_training_required', 'true'::jsonb)) as x(k, v)
on conflict do nothing;

create or replace function app.setting_int(p_key text, p_default integer)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce((select (value #>> '{}')::integer from public.settings where key = p_key and branch_id is null and business_id = app.staff_business_id()), p_default)
$$;

-- ───────────── Attendance (staff rules §1, §4, §11) ─────────────
create table public.staff_attendance (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  branch_id        uuid not null references public.branches (id),
  staff_id         uuid not null references public.staff_profiles (id),
  work_date        date not null,
  expected_at      timestamptz,             -- opening time minus the reporting buffer
  check_in_at      timestamptz not null,
  late_minutes     integer not null default 0,
  check_out_at     timestamptz,
  handover_note    text,
  lunch_batch      smallint check (lunch_batch in (1, 2)),
  on_break_since   timestamptz,
  break_minutes    integer not null default 0,
  created_at       timestamptz not null default now(),
  unique (staff_id, work_date)
);
create index staff_attendance_branch_idx on public.staff_attendance (branch_id, work_date);
create index staff_attendance_business_idx on public.staff_attendance (business_id);

create or replace function public.check_in(p_branch uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := app.staff_id();
  v_day date := app.branch_date(p_branch, now());
  v_open time;
  v_tz text := (select timezone from public.branches where id = p_branch);
  v_expected timestamptz;
  v_late integer := 0;
  v_id uuid;
  v_count integer;
begin
  if v_staff is null or p_branch not in (select app.accessible_branch_ids()) then raise exception 'You don''t work at that branch' using errcode = '42501'; end if;
  if exists (select 1 from public.staff_attendance where staff_id = v_staff and work_date = v_day) then raise exception 'You have already checked in today' using errcode = '23514'; end if;
  select opens_at into v_open from public.working_hours where branch_id = p_branch and weekday = extract(dow from v_day) and not is_closed;
  if v_open is not null then
    v_expected := ((v_day + v_open) - make_interval(mins => app.setting_int('hr.report_minutes_before_opening', 10))) at time zone v_tz;
    if now() > v_expected + make_interval(mins => app.setting_int('hr.grace_minutes', 5)) then
      v_late := ceil(extract(epoch from now() - v_expected) / 60);
    end if;
  end if;
  insert into public.staff_attendance (business_id, branch_id, staff_id, work_date, expected_at, check_in_at, late_minutes)
  values ((select business_id from public.branches where id = p_branch), p_branch, v_staff, v_day, v_expected, now(), v_late)
  returning id into v_id;
  if v_late > 0 then
    select count(*) into v_count from public.staff_attendance where staff_id = v_staff and late_minutes > 0 and work_date > v_day - 30;
    if v_count >= app.setting_int('hr.late_alert_count_30d', 3) then
      perform app.notify_staff(app.staff_in_role(p_branch, 'branch_manager') || app.staff_in_role(p_branch, 'hr_admin')
        || coalesce((select array[reports_to] from public.staff_profiles where id = v_staff and reports_to is not null), '{}'::uuid[]),
        'hr', 'Repeated late arrival', (select full_name from public.staff_profiles where id = v_staff) || ' was late ' || v_count || ' times in 30 days', '/hr?tab=team');
    end if;
  end if;
  return v_id;
end;
$$;

/** Check-out needs a handover note (staff rules §11). */
create or replace function public.check_out(p_handover text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a public.staff_attendance;
begin
  select * into a from public.staff_attendance where staff_id = app.staff_id() and check_out_at is null order by work_date desc limit 1 for update;
  if a.id is null then raise exception 'You haven''t checked in' using errcode = '23514'; end if;
  if coalesce(trim(p_handover), '') = '' then raise exception 'Write a handover note (pending patients, tasks, anything the next person should know) — or "Nothing pending"' using errcode = '23514'; end if;
  update public.staff_attendance set check_out_at = now(), handover_note = trim(p_handover),
    break_minutes = break_minutes + coalesce(ceil(extract(epoch from now() - on_break_since) / 60)::int, 0), on_break_since = null where id = a.id;
end;
$$;

/** Lunch in two batches; reception must never be left unattended (staff rules §3, §4). */
create or replace function public.toggle_break(p_batch smallint)
returns text language plpgsql security definer set search_path = '' as $$
declare
  a public.staff_attendance;
  v_role text := app.staff_role();
begin
  select * into a from public.staff_attendance where staff_id = app.staff_id() and work_date = app.branch_date(branch_id, now()) and check_out_at is null for update;
  if a.id is null then raise exception 'Check in first' using errcode = '23514'; end if;
  if a.on_break_since is not null then
    update public.staff_attendance set break_minutes = break_minutes + ceil(extract(epoch from now() - on_break_since) / 60)::int, on_break_since = null where id = a.id;
    return 'back';
  end if;
  if v_role = 'front_desk' and not exists (
      select 1 from public.staff_attendance x join public.staff_profiles s on s.id = x.staff_id
       where x.branch_id = a.branch_id and x.work_date = a.work_date and x.check_out_at is null and x.on_break_since is null
         and s.role_key = 'front_desk' and x.staff_id <> a.staff_id) then
    raise exception 'You are the only one at reception. Ask a colleague to cover reception before going on break (SOP: reception is never left unattended).' using errcode = '23514';
  end if;
  update public.staff_attendance set on_break_since = now(), lunch_batch = coalesce(p_batch, lunch_batch) where id = a.id;
  return 'on_break';
end;
$$;

-- ───────────── Leave & shift changes (SOP 9.1; staff rules §7) ─────────────
create table public.leave_requests (
  id             uuid primary key default app.uuid7(),
  business_id    uuid not null references public.businesses (id),
  staff_id       uuid not null references public.staff_profiles (id),
  from_date      date not null,
  to_date        date not null check (to_date >= from_date),
  kind           text not null check (kind in ('casual', 'sick', 'earned', 'emergency', 'unpaid', 'other')),
  reason         text not null check (length(trim(reason)) >= 3),
  is_emergency   boolean not null default false,
  status         text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by     uuid references public.staff_profiles (id),
  decided_at     timestamptz,
  decision_note  text,
  created_at     timestamptz not null default now()
);
create index leave_requests_staff_idx on public.leave_requests (staff_id, from_date);
create index leave_requests_business_idx on public.leave_requests (business_id, status);
create index leave_requests_decided_by_idx on public.leave_requests (decided_by);

create or replace function public.request_leave(p_from date, p_to date, p_kind text, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := app.staff_id();
  v_weekend boolean;
  v_emergency boolean := p_kind in ('emergency', 'sick');
  v_id uuid;
  s public.staff_profiles;
begin
  if v_staff is null then raise exception 'Not signed in as staff' using errcode = '42501'; end if;
  if p_to < p_from then raise exception 'The end date is before the start date' using errcode = '23514'; end if;
  if p_from < current_date - 3 then raise exception 'Leave can''t start that far in the past' using errcode = '23514'; end if;
  -- Friday, Saturday and Sunday are important operational days: only emergency leave (staff rules §7).
  select exists (select 1 from generate_series(p_from, p_to, interval '1 day') d where extract(dow from d) in (0, 5, 6)) into v_weekend;
  if v_weekend and not v_emergency then
    raise exception 'Leave on Friday, Saturday or Sunday is only for genuine emergencies. Choose "Emergency" and explain, or change the dates.' using errcode = '23514';
  end if;
  if not v_emergency and p_from < current_date + app.setting_int('hr.planned_leave_notice_days', 3) then
    raise exception 'Planned leave must be requested at least % days in advance', app.setting_int('hr.planned_leave_notice_days', 3) using errcode = '23514';
  end if;
  insert into public.leave_requests (business_id, staff_id, from_date, to_date, kind, reason, is_emergency)
  values (app.staff_business_id(), v_staff, p_from, p_to, p_kind, trim(p_reason), v_emergency)
  returning id into v_id;
  select * into s from public.staff_profiles where id = v_staff;
  perform app.notify_staff(coalesce(case when s.reports_to is not null then array[s.reports_to] end, '{}'::uuid[]) || app.staff_in_role(s.home_branch_id, 'branch_manager') || app.staff_in_role(s.home_branch_id, 'hr_admin'),
    'hr', 'Leave request' || case when v_emergency then ' (emergency)' else '' end, s.full_name || ': ' || to_char(p_from, 'DD Mon') || ' – ' || to_char(p_to, 'DD Mon'), '/hr?tab=team');
  return v_id;
end;
$$;

create or replace function public.decide_leave(p_request uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.leave_requests;
  s public.staff_profiles;
begin
  select * into r from public.leave_requests where id = p_request for update;
  if r.id is null or r.business_id <> app.staff_business_id() then raise exception 'Request not found'; end if;
  select * into s from public.staff_profiles where id = r.staff_id;
  if p_status = 'cancelled' then
    if r.staff_id <> app.staff_id() then raise exception 'Only the person who asked can cancel' using errcode = '42501'; end if;
  else
    if not (app.has_perm('hr', 'approve') and (s.home_branch_id in (select app.accessible_branch_ids())) or s.reports_to = app.staff_id()) then
      raise exception 'Only the reporting manager, Center Head or HR decides leave' using errcode = '42501';
    end if;
    if r.staff_id = app.staff_id() then raise exception 'You can''t approve your own leave' using errcode = '42501'; end if;
    if p_status not in ('approved', 'rejected') then raise exception 'Unknown decision'; end if;
    if p_status = 'rejected' and coalesce(trim(p_note), '') = '' then raise exception 'Give a reason' using errcode = '23514'; end if;
  end if;
  if r.status <> 'pending' and not (p_status = 'cancelled' and r.status = 'approved' and r.from_date > current_date) then raise exception 'Already %', r.status using errcode = '23514'; end if;
  update public.leave_requests set status = p_status, decided_by = app.staff_id(), decided_at = now(), decision_note = nullif(trim(p_note), '') where id = r.id;
  if p_status <> 'cancelled' then
    perform app.notify_staff(array[r.staff_id], 'hr', 'Leave ' || p_status, to_char(r.from_date, 'DD Mon') || ' – ' || to_char(r.to_date, 'DD Mon') || coalesce(' · ' || nullif(trim(p_note), ''), ''), '/hr');
  end if;
end;
$$;

create table public.shift_change_requests (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  staff_id         uuid not null references public.staff_profiles (id),
  work_date        date not null,
  current_shift    text not null,
  requested_shift  text not null,
  swap_with        uuid references public.staff_profiles (id),
  reason           text not null check (length(trim(reason)) >= 3),
  status           text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by       uuid references public.staff_profiles (id),
  decided_at       timestamptz,
  created_at       timestamptz not null default now()
);
create index shift_change_requests_staff_idx on public.shift_change_requests (staff_id, work_date);
create index shift_change_requests_business_idx on public.shift_change_requests (business_id, status);
create index shift_change_requests_swap_idx on public.shift_change_requests (swap_with);
create index shift_change_requests_decided_by_idx on public.shift_change_requests (decided_by);

create or replace function public.request_shift_change(p_date date, p_current text, p_requested text, p_swap uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  s public.staff_profiles;
begin
  select * into s from public.staff_profiles where id = app.staff_id();
  if s.id is null then raise exception 'Not signed in as staff' using errcode = '42501'; end if;
  insert into public.shift_change_requests (business_id, staff_id, work_date, current_shift, requested_shift, swap_with, reason)
  values (s.business_id, s.id, p_date, trim(p_current), trim(p_requested), p_swap, trim(p_reason)) returning id into v_id;
  perform app.notify_staff(coalesce(case when s.reports_to is not null then array[s.reports_to] end, '{}'::uuid[]) || app.staff_in_role(s.home_branch_id, 'branch_manager'),
    'hr', 'Shift change request', s.full_name || ' · ' || to_char(p_date, 'DD Mon'), '/hr?tab=team');
  return v_id;
end;
$$;

create or replace function public.decide_shift_change(p_request uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.shift_change_requests;
  s public.staff_profiles;
begin
  select * into r from public.shift_change_requests where id = p_request for update;
  if r.id is null or r.business_id <> app.staff_business_id() then raise exception 'Request not found'; end if;
  if r.status <> 'pending' then raise exception 'Already %', r.status using errcode = '23514'; end if;
  select * into s from public.staff_profiles where id = r.staff_id;
  if p_status = 'cancelled' then
    if r.staff_id <> app.staff_id() then raise exception 'Only the person who asked can cancel' using errcode = '42501'; end if;
  elsif not ((app.has_perm('hr', 'approve') and s.home_branch_id in (select app.accessible_branch_ids())) or s.reports_to = app.staff_id()) or r.staff_id = app.staff_id() then
    raise exception 'Only the manager decides shift changes' using errcode = '42501';
  end if;
  update public.shift_change_requests set status = p_status, decided_by = app.staff_id(), decided_at = now() where id = r.id;
  if p_status <> 'cancelled' then perform app.notify_staff(array[r.staff_id], 'hr', 'Shift change ' || p_status, to_char(r.work_date, 'DD Mon'), '/hr'); end if;
end;
$$;

-- ───────────── Training register & equipment authorisation (SOP 9.3, 6.2) ─────────────
create table public.training_records (
  id              uuid primary key default app.uuid7(),
  business_id     uuid not null references public.businesses (id),
  staff_id        uuid not null references public.staff_profiles (id),
  kind            text not null check (kind in ('induction', 'sop', 'clinical', 'equipment', 'hygiene', 'customer_service', 'other')),
  title           text not null check (length(trim(title)) > 0),
  equipment_kind  text,                 -- for equipment training: the machine type this authorises
  trainer         text not null,
  trained_on      date not null,
  valid_until     date,
  competency      text not null default 'competent' check (competency in ('competent', 'needs_support')),
  notes           text,
  recorded_by     uuid not null references public.staff_profiles (id),
  created_at      timestamptz not null default now(),
  check (kind <> 'equipment' or equipment_kind is not null)
);
create index training_records_staff_idx on public.training_records (staff_id, trained_on desc);
create index training_records_business_idx on public.training_records (business_id);
create index training_records_recorded_by_idx on public.training_records (recorded_by);

create or replace function app.staff_can_operate(p_staff uuid, p_equipment uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select kind from public.equipment where id = p_equipment) is null
      or exists (select 1 from public.training_records t
                  where t.staff_id = p_staff and t.kind = 'equipment' and t.competency = 'competent'
                    and lower(t.equipment_kind) = lower((select kind from public.equipment where id = p_equipment))
                    and (t.valid_until is null or t.valid_until >= current_date))
$$;

-- "Only trained and authorised employees may operate machines" (SOP 6.2): extend the treatment gate.
create or replace function app.treatment_operator_gate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.equipment_id is not null
     and coalesce((select (value #>> '{}')::boolean from public.settings where key = 'hr.equipment_training_required' and branch_id is null and business_id = new.business_id), true)
     and not app.staff_can_operate(new.performed_by, new.equipment_id) then
    raise exception '% is not recorded as trained on this machine type. HR records equipment training in the training register.',
      (select full_name from public.staff_profiles where id = new.performed_by) using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger treatment_records_operator_gate before insert on public.treatment_records for each row execute function app.treatment_operator_gate();

-- ───────────── SOP library & acknowledgement (SOP 17, 18) ─────────────
insert into storage.buckets (id, name, public) values ('sop-documents', 'sop-documents', false) on conflict do nothing;

create table public.sop_documents (
  id              uuid primary key default app.uuid7(),
  business_id     uuid not null references public.businesses (id),
  title           text not null,
  role_keys       text[] not null,           -- designations this manual applies to
  version         text not null,
  effective_date  date not null,
  file_path       text,                       -- in the sop-documents bucket: {business}/{file}
  prepared_by     text,
  reviewed_by     text,
  approved_by     text,
  review_due      date,
  status          text not null default 'active' check (status in ('active', 'superseded')),
  created_at      timestamptz not null default now()
);
create index sop_documents_business_idx on public.sop_documents (business_id, status);

create table public.sop_acknowledgements (
  id                    uuid primary key default app.uuid7(),
  business_id           uuid not null references public.businesses (id),
  sop_document_id       uuid not null references public.sop_documents (id),
  staff_id              uuid not null references public.staff_profiles (id),
  employee_name         text not null,
  designation           text not null,
  branch_id             uuid not null references public.branches (id),
  reporting_manager_id  uuid references public.staff_profiles (id),
  signature             jsonb not null,       -- vector strokes
  acknowledged_at       timestamptz not null default now(),
  unique (sop_document_id, staff_id)
);
create index sop_acknowledgements_staff_idx on public.sop_acknowledgements (staff_id);
create index sop_acknowledgements_business_idx on public.sop_acknowledgements (business_id);
create index sop_acknowledgements_branch_idx on public.sop_acknowledgements (branch_id);
create index sop_acknowledgements_manager_idx on public.sop_acknowledgements (reporting_manager_id);

insert into public.sop_documents (business_id, title, role_keys, version, effective_date, file_path, prepared_by, reviewed_by, approved_by, review_due)
select b.id, x.title, x.roles, '1.0', date '2026-11-01', b.id || '/' || x.file, 'Operations Department', 'Medical Director', 'Management', date '2027-11-01'
from public.businesses b,
  (values
    ('Receptionist SOP Manual', array['front_desk'], 'SOP_Receptionist.docx'),
    ('Doctor SOP Manual', array['doctor'], 'SOP_Doctor.docx'),
    ('Technician SOP Manual', array['technician', 'therapist'], 'SOP_Technician.docx'),
    ('Accountant SOP Manual', array['accountant', 'pharmacist'], 'SOP_Accountant.docx'),
    ('Admin / HR SOP Manual', array['hr_admin'], 'SOP_Admin HR.docx'),
    ('Common Operations Manual (Center Head)', array['branch_manager', 'super_admin', 'counsellor'], 'SOP_Center Head.docx')
  ) as x(title, roles, file);

/** The active SOP the signed-in staff member still has to acknowledge, if any (shown before they use the app). */
create or replace function public.my_pending_sop()
returns uuid language sql stable security definer set search_path = '' as $$
  select d.id from public.sop_documents d
   where d.business_id = app.staff_business_id() and d.status = 'active' and app.staff_role() = any(d.role_keys)
     and not exists (select 1 from public.sop_acknowledgements a where a.sop_document_id = d.id and a.staff_id = app.staff_id())
   order by d.effective_date limit 1
$$;

create or replace function public.acknowledge_sop(p_document uuid, p_branch uuid, p_signature jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  s public.staff_profiles;
begin
  select * into s from public.staff_profiles where id = app.staff_id();
  if s.id is null then raise exception 'Not signed in as staff' using errcode = '42501'; end if;
  if not exists (select 1 from public.sop_documents where id = p_document and business_id = s.business_id and status = 'active') then raise exception 'Unknown SOP'; end if;
  if p_branch not in (select app.accessible_branch_ids()) then raise exception 'Choose your branch' using errcode = '23514'; end if;
  if jsonb_typeof(p_signature) <> 'array' or jsonb_array_length(p_signature) = 0 then raise exception 'Sign the acknowledgement' using errcode = '23514'; end if;
  insert into public.sop_acknowledgements (business_id, sop_document_id, staff_id, employee_name, designation, branch_id, reporting_manager_id, signature)
  values (s.business_id, p_document, s.id, s.full_name, (select label from public.roles where key = s.role_key), p_branch, s.reports_to, p_signature)
  on conflict (sop_document_id, staff_id) do nothing;
  -- Acknowledging is part of SOP training (training register).
  insert into public.training_records (business_id, staff_id, kind, title, trainer, trained_on, recorded_by)
  select s.business_id, s.id, 'sop', 'SOP acknowledged: ' || title || ' v' || version, 'Self (read & signed)', current_date, s.id from public.sop_documents where id = p_document;
end;
$$;

-- ───────────── Joining & exit checklists, conduct log ─────────────
create table public.staff_checklists (
  id            uuid primary key default app.uuid7(),
  business_id   uuid not null references public.businesses (id),
  staff_id      uuid not null references public.staff_profiles (id),
  kind          text not null check (kind in ('joining', 'exit')),
  items         jsonb not null,               -- [{label, done, done_by, done_at}]
  started_by    uuid not null references public.staff_profiles (id),
  completed_at  timestamptz,
  created_at    timestamptz not null default now(),
  unique (staff_id, kind)
);
create index staff_checklists_business_idx on public.staff_checklists (business_id);
create index staff_checklists_started_by_idx on public.staff_checklists (started_by);

create or replace function public.start_staff_checklist(p_staff uuid, p_kind text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_items text[];
begin
  if not app.has_perm('hr', 'edit') then raise exception 'Only HR runs joining and exit checklists' using errcode = '42501'; end if;
  if not exists (select 1 from public.staff_profiles where id = p_staff and business_id = app.staff_business_id()) then raise exception 'Unknown staff member'; end if;
  v_items := case p_kind
    when 'joining' then array['Offer letter and joining documents collected (ID, address, qualifications, registration)', 'Bank details and salary structure recorded', 'Employee ID card issued',
      'Uniform issued', 'System login created with the right role and branch', 'Induction done (HR / Clinic Manager)', 'SOP training done and SOP acknowledged in MAYUR',
      'Equipment training recorded before operating any machine', 'Hygiene training done', 'Reporting manager assigned']
    else array['Handover of patients, tasks and documents done', 'Pending advances, wallet or cash settled', 'Employee ID card returned', 'Uniform and clinic property returned',
      'System login deactivated', 'Final settlement processed', 'Exit interview recorded'] end;
  insert into public.staff_checklists (business_id, staff_id, kind, items, started_by)
  values (app.staff_business_id(), p_staff, p_kind, (select jsonb_agg(jsonb_build_object('label', l, 'done', false)) from unnest(v_items) l), app.staff_id())
  on conflict (staff_id, kind) do nothing returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.tick_staff_checklist(p_checklist uuid, p_index integer, p_done boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c public.staff_checklists;
  v_items jsonb;
begin
  if not app.has_perm('hr', 'edit') then raise exception 'Only HR updates these checklists' using errcode = '42501'; end if;
  select * into c from public.staff_checklists where id = p_checklist and business_id = app.staff_business_id() for update;
  if c.id is null then raise exception 'Checklist not found'; end if;
  v_items := jsonb_set(c.items, array[p_index::text], (c.items->p_index) || jsonb_build_object('done', p_done, 'done_by', app.staff_id(), 'done_at', now()));
  update public.staff_checklists set items = v_items,
    completed_at = case when not exists (select 1 from jsonb_array_elements(v_items) i where not (i->>'done')::boolean) then now() end where id = c.id;
end;
$$;

create table public.staff_conduct_notes (
  id           uuid primary key default app.uuid7(),
  business_id  uuid not null references public.businesses (id),
  staff_id     uuid not null references public.staff_profiles (id),
  kind         text not null check (kind in ('late', 'absence', 'conduct', 'grooming', 'phone_use', 'appreciation', 'other')),
  note         text not null check (length(trim(note)) >= 3),
  recorded_by  uuid not null references public.staff_profiles (id),
  created_at   timestamptz not null default now()
);
create index staff_conduct_notes_staff_idx on public.staff_conduct_notes (staff_id, created_at desc);
create index staff_conduct_notes_business_idx on public.staff_conduct_notes (business_id);
create index staff_conduct_notes_by_idx on public.staff_conduct_notes (recorded_by);

-- ───────────── RLS & grants ─────────────
revoke all on public.staff_attendance, public.leave_requests, public.shift_change_requests, public.training_records, public.sop_documents,
  public.sop_acknowledgements, public.staff_checklists, public.staff_conduct_notes from anon;
revoke insert, update, delete, truncate on public.staff_attendance, public.leave_requests, public.shift_change_requests, public.sop_acknowledgements,
  public.staff_checklists from authenticated;
revoke update, delete, truncate on public.training_records, public.staff_conduct_notes from authenticated;
revoke delete, truncate on public.sop_documents from authenticated;
grant select on public.staff_attendance, public.leave_requests, public.shift_change_requests, public.training_records, public.sop_documents,
  public.sop_acknowledgements, public.staff_checklists, public.staff_conduct_notes to authenticated;
grant insert on public.training_records, public.staff_conduct_notes to authenticated;
grant insert, update on public.sop_documents to authenticated;

alter table public.staff_attendance enable row level security;
alter table public.leave_requests enable row level security;
alter table public.shift_change_requests enable row level security;
alter table public.training_records enable row level security;
alter table public.sop_documents enable row level security;
alter table public.sop_acknowledgements enable row level security;
alter table public.staff_checklists enable row level security;
alter table public.staff_conduct_notes enable row level security;

-- Own records always; HR / Center Head (hr.approve) for their branches; reporting managers for their reports.
create policy staff_attendance_select on public.staff_attendance for select to authenticated
  using (staff_id = (select app.staff_id()) or ((select app.has_perm('hr', 'approve')) and branch_id in (select app.accessible_branch_ids()))
         or exists (select 1 from public.staff_profiles s where s.id = staff_id and s.reports_to = (select app.staff_id())));
create policy leave_requests_select on public.leave_requests for select to authenticated
  using (staff_id = (select app.staff_id()) or exists (select 1 from public.staff_profiles s where s.id = staff_id and
         (s.reports_to = (select app.staff_id()) or ((select app.has_perm('hr', 'approve')) and s.home_branch_id in (select app.accessible_branch_ids())))));
create policy shift_change_requests_select on public.shift_change_requests for select to authenticated
  using (staff_id = (select app.staff_id()) or swap_with = (select app.staff_id()) or exists (select 1 from public.staff_profiles s where s.id = staff_id and
         (s.reports_to = (select app.staff_id()) or ((select app.has_perm('hr', 'approve')) and s.home_branch_id in (select app.accessible_branch_ids())))));
create policy training_records_select on public.training_records for select to authenticated
  using (business_id = (select app.staff_business_id()) and (staff_id = (select app.staff_id()) or (select app.has_perm('hr', 'approve')) or (select app.has_perm('hr', 'edit'))));
create policy training_records_insert on public.training_records for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and recorded_by = (select app.staff_id()) and (select app.has_perm('hr', 'edit')));
create policy sop_documents_select on public.sop_documents for select to authenticated using (business_id = (select app.staff_business_id()));
create policy sop_documents_insert on public.sop_documents for insert to authenticated with check (business_id = (select app.staff_business_id()) and (select app.is_super_admin()));
create policy sop_documents_update on public.sop_documents for update to authenticated using (business_id = (select app.staff_business_id()) and (select app.is_super_admin())) with check (business_id = (select app.staff_business_id()));
create policy sop_acknowledgements_select on public.sop_acknowledgements for select to authenticated
  using (business_id = (select app.staff_business_id()) and (staff_id = (select app.staff_id()) or (select app.has_perm('hr', 'approve')) or (select app.has_perm('hr', 'edit'))));
create policy staff_checklists_select on public.staff_checklists for select to authenticated
  using (business_id = (select app.staff_business_id()) and ((select app.has_perm('hr', 'edit')) or (select app.has_perm('hr', 'approve')) or staff_id = (select app.staff_id())));
create policy staff_conduct_notes_select on public.staff_conduct_notes for select to authenticated
  using (business_id = (select app.staff_business_id()) and ((select app.has_perm('hr', 'approve')) or staff_id = (select app.staff_id())));
create policy staff_conduct_notes_insert on public.staff_conduct_notes for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and recorded_by = (select app.staff_id()) and (select app.has_perm('hr', 'approve'))
              and exists (select 1 from public.staff_profiles s where s.id = staff_id and s.business_id = staff_conduct_notes.business_id));

create policy sop_documents_read on storage.objects for select to authenticated
  using (bucket_id = 'sop-documents' and (storage.foldername(name))[1] = (select app.staff_business_id())::text);

revoke all on function public.check_in(uuid), public.check_out(text), public.toggle_break(smallint), public.request_leave(date, date, text, text),
  public.decide_leave(uuid, text, text), public.request_shift_change(date, text, text, uuid, text), public.decide_shift_change(uuid, text),
  public.my_pending_sop(), public.acknowledge_sop(uuid, uuid, jsonb), public.start_staff_checklist(uuid, text),
  public.tick_staff_checklist(uuid, integer, boolean) from public, anon;
grant execute on function public.check_in(uuid), public.check_out(text), public.toggle_break(smallint), public.request_leave(date, date, text, text),
  public.decide_leave(uuid, text, text), public.request_shift_change(date, text, text, uuid, text), public.decide_shift_change(uuid, text),
  public.my_pending_sop(), public.acknowledge_sop(uuid, uuid, jsonb), public.start_staff_checklist(uuid, text),
  public.tick_staff_checklist(uuid, integer, boolean) to authenticated;
revoke all on function app.setting_int(text, integer), app.staff_can_operate(uuid, uuid), app.treatment_operator_gate() from public, anon;
grant execute on function app.setting_int(text, integer), app.staff_can_operate(uuid, uuid) to authenticated;
