-- 043 · SOP compliance S2 — daily operations (PRD §6.17 items 4–6, 19–24; SOP §5, §6, §7, §12).
-- Daily opening / midday / closing checklists (closing sign-off gates day close), equipment register
-- with the daily equipment checklist, malfunction → out of service, maintenance & calibration,
-- sterilisation and biomedical-waste registers, branch emergency contacts, stock requirements (indent),
-- purchase approval before ordering, receipt verification, and "report an issue".

insert into public.role_permissions (role_key, module, action)
select r, 'operations', a from unnest(array['doctor', 'technician', 'therapist', 'front_desk', 'counsellor', 'pharmacist', 'accountant']) r,
       unnest(array['view', 'create']) a
on conflict do nothing;

-- ───────────── Daily checklists (SOP §12) ─────────────
create table public.checklist_templates (
  id           uuid primary key default app.uuid7(),
  business_id  uuid not null references public.businesses (id),
  kind         text not null check (kind in ('opening', 'midday', 'closing')),
  sort         integer not null default 0,
  label        text not null check (length(trim(label)) > 0),
  responsible  text not null,      -- as written in the SOP: Front Office, Clinical Team, Manager…
  is_active    boolean not null default true,
  created_at   timestamptz not null default now()
);
create index checklist_templates_business_idx on public.checklist_templates (business_id, kind, sort);

create table public.checklist_runs (
  id              uuid primary key default app.uuid7(),
  business_id     uuid not null references public.businesses (id),
  branch_id       uuid not null references public.branches (id),
  kind            text not null check (kind in ('opening', 'midday', 'closing')),
  run_date        date not null,
  signed_off_by   uuid references public.staff_profiles (id),
  signed_off_at   timestamptz,
  created_at      timestamptz not null default now(),
  unique (branch_id, kind, run_date)
);
create index checklist_runs_business_idx on public.checklist_runs (business_id);
create index checklist_runs_signed_idx on public.checklist_runs (signed_off_by);

create table public.checklist_run_items (
  run_id       uuid not null references public.checklist_runs (id),
  template_id  uuid not null references public.checklist_templates (id),
  done         boolean not null default false,
  note         text,
  done_by      uuid references public.staff_profiles (id),
  done_at      timestamptz,
  primary key (run_id, template_id)
);
create index checklist_run_items_template_idx on public.checklist_run_items (template_id);
create index checklist_run_items_done_by_idx on public.checklist_run_items (done_by);

insert into public.checklist_templates (business_id, kind, sort, label, responsible)
select b.id, x.kind, x.sort, x.label, x.responsible from public.businesses b,
  (values
    ('opening', 1, 'Light the diya and morning prayer', 'All staff'),
    ('opening', 2, 'Check clinic cleanliness', 'Housekeeping'),
    ('opening', 3, 'Verify staff attendance', 'Manager'),
    ('opening', 4, 'Check reception readiness', 'Front Office'),
    ('opening', 5, 'Check treatment rooms', 'Clinical Team'),
    ('opening', 6, 'Verify equipment readiness (daily equipment checklist done)', 'Assigned Operator'),
    ('opening', 7, 'Check consumable availability', 'Inventory In-charge'),
    ('opening', 8, 'Review appointments', 'Front Office'),
    ('opening', 9, 'Check emergency supplies', 'Clinical Team'),
    ('midday', 1, 'Lunch in two batches; reception covered throughout', 'Manager'),
    ('midday', 2, 'Eating area cleaned; common areas freshened up after lunch', 'Designated staff'),
    ('closing', 1, 'Complete patient documentation', 'Clinical Team'),
    ('closing', 2, 'Complete billing', 'Front Office'),
    ('closing', 3, 'Reconcile collections', 'Manager / Accounts'),
    ('closing', 4, 'Update inventory, where required', 'Inventory In-charge'),
    ('closing', 5, 'Clean treatment rooms', 'Clinical / Housekeeping'),
    ('closing', 6, 'Secure patient records', 'Manager'),
    ('closing', 7, 'Switch off equipment as instructed', 'Assigned Operator'),
    ('closing', 8, 'Check electrical and safety requirements', 'Manager'),
    ('closing', 9, 'Secure medicines and products', 'Authorised Staff'),
    ('closing', 10, 'Lock the premises', 'Authorised Person')
  ) as x(kind, sort, label, responsible);

/** Ticks (or unticks) one item of today's branch checklist, creating the day's run on first use. */
create or replace function public.tick_checklist_item(p_branch uuid, p_kind text, p_template uuid, p_done boolean, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_run public.checklist_runs;
  v_day date := app.branch_date(p_branch, now());
begin
  if not app.has_perm('operations', 'create') then raise exception 'You can''t update checklists' using errcode = '42501'; end if;
  if p_branch not in (select app.accessible_branch_ids()) then raise exception 'You don''t work at that branch' using errcode = '42501'; end if;
  if not exists (select 1 from public.checklist_templates t join public.branches b on b.business_id = t.business_id
                 where t.id = p_template and b.id = p_branch and t.kind = p_kind and t.is_active) then
    raise exception 'Unknown checklist item';
  end if;
  insert into public.checklist_runs (business_id, branch_id, kind, run_date)
  values ((select business_id from public.branches where id = p_branch), p_branch, p_kind, v_day)
  on conflict (branch_id, kind, run_date) do nothing;
  select * into v_run from public.checklist_runs where branch_id = p_branch and kind = p_kind and run_date = v_day;
  if v_run.signed_off_at is not null then raise exception 'Today''s % checklist is already signed off', p_kind using errcode = '23514'; end if;
  insert into public.checklist_run_items (run_id, template_id, done, note, done_by, done_at)
  values (v_run.id, p_template, p_done, nullif(trim(p_note), ''), app.staff_id(), case when p_done then now() end)
  on conflict (run_id, template_id) do update
    set done = excluded.done, note = coalesce(excluded.note, public.checklist_run_items.note), done_by = excluded.done_by, done_at = excluded.done_at;
end;
$$;

/** Center Head sign-off: every active item must be done. */
create or replace function public.sign_off_checklist(p_branch uuid, p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_run public.checklist_runs;
  v_missing text;
begin
  if not app.has_perm('operations', 'approve') then raise exception 'Only the Center Head signs off checklists' using errcode = '42501'; end if;
  if p_branch not in (select app.accessible_branch_ids()) then raise exception 'You don''t work at that branch' using errcode = '42501'; end if;
  select * into v_run from public.checklist_runs where branch_id = p_branch and kind = p_kind and run_date = app.branch_date(p_branch, now()) for update;
  select string_agg(t.label, '; ' order by t.sort) into v_missing
    from public.checklist_templates t join public.branches b on b.business_id = t.business_id and b.id = p_branch
   where t.kind = p_kind and t.is_active
     and not exists (select 1 from public.checklist_run_items i where i.run_id = v_run.id and i.template_id = t.id and i.done);
  if v_run.id is null or v_missing is not null then raise exception 'Still to do: %', coalesce(v_missing, 'everything') using errcode = '23514'; end if;
  update public.checklist_runs set signed_off_by = app.staff_id(), signed_off_at = now() where id = v_run.id;
end;
$$;

-- Day close needs the closing checklist signed off (SOP 12.2 + 10.3).
create or replace function app.day_close_checklist_gate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.checklist_runs where branch_id = new.branch_id and kind = 'closing' and run_date = new.day and signed_off_at is not null) then
    raise exception 'Sign off today''s closing checklist (Operations) before closing the day' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger day_closures_checklist_gate before insert on public.day_closures for each row execute function app.day_close_checklist_gate();

-- ───────────── Equipment register (SOP §6) ─────────────
alter table public.equipment add column serial_no text;
alter table public.equipment add column manufacturer text;
alter table public.equipment add column model text;
alter table public.equipment add column installed_on date;
alter table public.equipment add column service_interval_days integer check (service_interval_days is null or service_interval_days > 0);
alter table public.equipment add column calibration_interval_days integer check (calibration_interval_days is null or calibration_interval_days > 0);
alter table public.equipment add column last_service_on date;
alter table public.equipment add column last_calibration_on date;
alter table public.equipment add column service_vendor text;
alter table public.equipment add column notes text;

create table public.equipment_daily_checks (
  id            uuid primary key default app.uuid7(),
  business_id   uuid not null references public.businesses (id),
  branch_id     uuid not null references public.branches (id),
  equipment_id  uuid not null references public.equipment (id),
  check_date    date not null,
  -- { condition, electrical, accessories, cleaned, calibration, log_updated : 'yes'|'no', malfunctions: 'yes'|'no'|'na' }
  items         jsonb not null,
  ok            boolean not null,
  note          text,
  checked_by    uuid not null references public.staff_profiles (id),
  checked_at    timestamptz not null default now(),
  unique (equipment_id, check_date)
);
create index equipment_daily_checks_branch_idx on public.equipment_daily_checks (branch_id, check_date);
create index equipment_daily_checks_business_idx on public.equipment_daily_checks (business_id);
create index equipment_daily_checks_by_idx on public.equipment_daily_checks (checked_by);

create table public.equipment_events (
  id            uuid primary key default app.uuid7(),
  business_id   uuid not null references public.businesses (id),
  branch_id     uuid not null references public.branches (id),
  equipment_id  uuid not null references public.equipment (id),
  kind          text not null check (kind in ('malfunction', 'repair', 'service', 'calibration', 'retired', 'note')),
  detail        text not null check (length(trim(detail)) > 0),
  vendor        text,
  cost_paise    bigint check (cost_paise is null or cost_paise >= 0),
  performed_on  date not null,
  recorded_by   uuid not null references public.staff_profiles (id),
  created_at    timestamptz not null default now()
);
create index equipment_events_equipment_idx on public.equipment_events (equipment_id, performed_on desc);
create index equipment_events_branch_idx on public.equipment_events (branch_id);
create index equipment_events_business_idx on public.equipment_events (business_id);
create index equipment_events_by_idx on public.equipment_events (recorded_by);

/** Daily equipment checklist (SOP 6.1). Any "No" takes the machine out of service and alerts the Center Head. */
create or replace function public.record_equipment_check(p_equipment uuid, p_items jsonb, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  e public.equipment;
  k text;
  v_ok boolean := true;
  v_id uuid;
begin
  select * into e from public.equipment where id = p_equipment for update;
  if e.id is null then raise exception 'Unknown machine'; end if;
  if not app.has_perm('operations', 'create') or e.branch_id not in (select app.accessible_branch_ids()) then raise exception 'You can''t check this machine' using errcode = '42501'; end if;
  foreach k in array array['condition', 'electrical', 'accessories', 'cleaned', 'calibration', 'log_updated'] loop
    if coalesce(p_items->>k, '') not in ('yes', 'no') then raise exception 'Answer every checklist item (Yes / No)' using errcode = '23514'; end if;
    if p_items->>k = 'no' then v_ok := false; end if;
  end loop;
  if coalesce(p_items->>'malfunctions', '') not in ('yes', 'no', 'na') then raise exception 'Answer "Malfunctions reported"' using errcode = '23514'; end if;
  if not v_ok and coalesce(trim(p_note), '') = '' then raise exception 'Describe what failed' using errcode = '23514'; end if;
  insert into public.equipment_daily_checks (business_id, branch_id, equipment_id, check_date, items, ok, note, checked_by)
  values ((select business_id from public.branches where id = e.branch_id), e.branch_id, e.id, app.branch_date(e.branch_id, now()), p_items, v_ok, nullif(trim(p_note), ''), app.staff_id())
  on conflict (equipment_id, check_date) do update set items = excluded.items, ok = excluded.ok, note = excluded.note, checked_by = excluded.checked_by, checked_at = now()
  returning id into v_id;
  if not v_ok then
    perform public.report_equipment_event(e.id, 'malfunction', 'Daily check failed: ' || trim(p_note), null, null, null);
  end if;
  return v_id;
end;
$$;

/** Equipment register entry. Malfunction → out of service + Center Head alert; repair (Center Head) → back in service. */
create or replace function public.report_equipment_event(p_equipment uuid, p_kind text, p_detail text, p_vendor text, p_cost bigint, p_on date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  e public.equipment;
  v_id uuid;
  v_on date;
begin
  select * into e from public.equipment where id = p_equipment for update;
  if e.id is null then raise exception 'Unknown machine'; end if;
  if e.branch_id not in (select app.accessible_branch_ids()) then raise exception 'You don''t work at that branch' using errcode = '42501'; end if;
  if p_kind in ('repair', 'retired') and not app.has_perm('operations', 'approve') then
    raise exception 'Only the Center Head returns a machine to service or retires it' using errcode = '42501';
  end if;
  if not app.has_perm('operations', 'create') then raise exception 'You can''t update the equipment register' using errcode = '42501'; end if;
  v_on := coalesce(p_on, app.branch_date(e.branch_id, now()));
  insert into public.equipment_events (business_id, branch_id, equipment_id, kind, detail, vendor, cost_paise, performed_on, recorded_by)
  values ((select business_id from public.branches where id = e.branch_id), e.branch_id, e.id, p_kind, trim(p_detail), nullif(trim(p_vendor), ''), p_cost, v_on, app.staff_id())
  returning id into v_id;
  if p_kind = 'malfunction' then
    update public.equipment set status = 'out_of_service' where id = e.id;
    perform app.notify_staff(app.staff_in_role(e.branch_id, 'branch_manager'), 'equipment', e.name || ' is out of service', trim(p_detail), '/operations/equipment/' || e.id);
  elsif p_kind = 'repair' then
    update public.equipment set status = 'in_service' where id = e.id;
  elsif p_kind = 'retired' then
    update public.equipment set status = 'retired', is_active = false where id = e.id;
  elsif p_kind = 'service' then
    update public.equipment set last_service_on = v_on, service_vendor = coalesce(nullif(trim(p_vendor), ''), service_vendor) where id = e.id;
  elsif p_kind = 'calibration' then
    update public.equipment set last_calibration_on = v_on where id = e.id;
  end if;
  return v_id;
end;
$$;

-- A machine needs today's daily check before it is used (SOP 6.2 "check machine condition before every use").
create or replace function app.treatment_equipment_gate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_exp date;
begin
  if new.equipment_id is not null
     and not exists (select 1 from public.equipment_daily_checks where equipment_id = new.equipment_id and check_date = app.branch_date(new.branch_id, now())) then
    raise exception 'Do today''s daily equipment checklist for this machine first (Operations → Equipment)' using errcode = '23514';
  end if;
  -- Sterilised instrument pack must be in the register and in date (SOP 5.3).
  if new.instrument_pack is not null then
    select expires_on into v_exp from public.sterilisation_cycles where branch_id = new.branch_id and upper(cycle_no) = upper(new.instrument_pack) order by sterilised_at desc limit 1;
    if not found then raise exception 'Pack / cycle % is not in the sterilisation register', new.instrument_pack using errcode = '23514'; end if;
    if v_exp < app.branch_date(new.branch_id, now()) then raise exception 'Pack / cycle % has expired; re-sterilise it', new.instrument_pack using errcode = '23514'; end if;
  end if;
  return new;
end;
$$;

-- Out-of-service machines can't be booked.
create or replace function app.appointments_equipment_gate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.equipment_id is not null and (tg_op = 'INSERT' or new.equipment_id is distinct from old.equipment_id)
     and exists (select 1 from public.equipment where id = new.equipment_id and status <> 'in_service') then
    raise exception 'That machine is out of service; choose another' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger appointments_equipment_gate before insert or update of equipment_id on public.appointments for each row execute function app.appointments_equipment_gate();

create view public.equipment_due with (security_invoker = true) as
select e.id, e.branch_id, e.name, e.kind, e.status,
       case when e.service_interval_days is not null then coalesce(e.last_service_on, e.installed_on, e.created_at::date) + e.service_interval_days end as service_due_on,
       case when e.calibration_interval_days is not null then coalesce(e.last_calibration_on, e.installed_on, e.created_at::date) + e.calibration_interval_days end as calibration_due_on
  from public.equipment e where e.is_active;

-- ───────────── Sterilisation & biomedical waste registers (SOP 5.3, 5.4) ─────────────
create table public.sterilisation_cycles (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  branch_id        uuid not null references public.branches (id),
  cycle_no         text not null check (length(trim(cycle_no)) > 0),
  method           text not null check (method in ('autoclave', 'chemical', 'dry_heat', 'uv', 'other')),
  load_description text not null check (length(trim(load_description)) > 0),
  sterilised_at    timestamptz not null default now(),
  expires_on       date not null,
  indicator_ok     boolean not null,
  notes            text,
  recorded_by      uuid not null references public.staff_profiles (id),
  created_at       timestamptz not null default now(),
  unique (branch_id, cycle_no)
);
create index sterilisation_cycles_branch_idx on public.sterilisation_cycles (branch_id, sterilised_at desc);
create index sterilisation_cycles_business_idx on public.sterilisation_cycles (business_id);
create index sterilisation_cycles_by_idx on public.sterilisation_cycles (recorded_by);

create trigger treatment_records_equipment_gate before insert on public.treatment_records for each row execute function app.treatment_equipment_gate();

create table public.biomedical_waste_logs (
  id            uuid primary key default app.uuid7(),
  business_id   uuid not null references public.businesses (id),
  branch_id     uuid not null references public.branches (id),
  log_date      date not null,
  category      text not null check (category in ('yellow', 'red', 'white', 'blue', 'general')),
  quantity_kg   numeric(8, 3) not null check (quantity_kg > 0),
  bags          integer check (bags is null or bags >= 0),
  handed_to     text,          -- authorised agency
  manifest_no   text,
  notes         text,
  recorded_by   uuid not null references public.staff_profiles (id),
  created_at    timestamptz not null default now()
);
create index biomedical_waste_logs_branch_idx on public.biomedical_waste_logs (branch_id, log_date desc);
create index biomedical_waste_logs_business_idx on public.biomedical_waste_logs (business_id);
create index biomedical_waste_logs_by_idx on public.biomedical_waste_logs (recorded_by);

-- ───────────── Emergency readiness (SOP 5.5) ─────────────
create table public.branch_emergency_contacts (
  id         uuid primary key default app.uuid7(),
  branch_id  uuid not null references public.branches (id),
  kind       text not null check (kind in ('ambulance', 'hospital', 'doctor', 'fire', 'police', 'other')),
  label      text not null check (length(trim(label)) > 0),
  phone      text not null check (length(trim(phone)) >= 3),
  sort       integer not null default 0
);
create index branch_emergency_contacts_branch_idx on public.branch_emergency_contacts (branch_id, sort);

insert into public.settings (business_id, branch_id, key, value)
select id, null, 'emergency.protocol', to_jsonb(
'1. Stop the procedure. Stay with the patient and call the doctor immediately.
2. Medical emergency: activate the emergency response — call the ambulance / nearest hospital below, keep the airway clear, start basic life support if trained.
3. Unexpected reaction: inform the doctor at once; keep the product and batch details.
4. Equipment malfunction: stop using the machine, switch it off, report it (Operations → Equipment) — it goes out of service.
5. Infection-control breach: isolate the affected items and inform the responsible person.
6. Patient needs higher-level care: arrange referral with the doctor.
7. Record an incident report afterwards.'::text)
from public.businesses
on conflict do nothing;

-- ───────────── Stock requirement (indent) → purchase approval → receipt (SOP 7.2) ─────────────
create table public.stock_requests (
  id             uuid primary key default app.uuid7(),
  business_id    uuid not null references public.businesses (id),
  branch_id      uuid not null references public.branches (id),
  items          jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) between 1 and 50), -- [{product_id?, name, qty, note}]
  notes          text,
  status         text not null default 'open' check (status in ('open', 'ordered', 'issued', 'rejected')),
  requested_by   uuid not null references public.staff_profiles (id),
  handled_by     uuid references public.staff_profiles (id),
  handled_note   text,
  po_id          uuid references public.purchase_orders (id),
  created_at     timestamptz not null default now(),
  handled_at     timestamptz
);
create index stock_requests_branch_idx on public.stock_requests (branch_id, status, created_at desc);
create index stock_requests_business_idx on public.stock_requests (business_id);
create index stock_requests_requested_by_idx on public.stock_requests (requested_by);
create index stock_requests_handled_by_idx on public.stock_requests (handled_by);
create index stock_requests_po_idx on public.stock_requests (po_id);

create or replace function public.request_stock(p_branch uuid, p_items jsonb, p_notes text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if app.staff_id() is null or p_branch not in (select app.accessible_branch_ids()) then raise exception 'You don''t work at that branch' using errcode = '42501'; end if;
  insert into public.stock_requests (business_id, branch_id, items, notes, requested_by)
  values ((select business_id from public.branches where id = p_branch), p_branch, p_items, nullif(trim(p_notes), ''), app.staff_id())
  returning id into v_id;
  perform app.notify_staff(app.staff_in_role(p_branch, 'pharmacist'), 'stock_request', 'Stock requested',
    (select full_name from public.staff_profiles where id = app.staff_id()) || ' needs ' || jsonb_array_length(p_items) || ' item(s)', '/pharmacy?tab=requests');
  return v_id;
end;
$$;

create or replace function public.handle_stock_request(p_request uuid, p_status text, p_note text, p_po uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.stock_requests;
begin
  select * into r from public.stock_requests where id = p_request for update;
  if r.id is null then raise exception 'Request not found'; end if;
  perform app.stock_gate(r.branch_id, 'edit');
  if p_status not in ('ordered', 'issued', 'rejected') then raise exception 'Unknown status'; end if;
  if p_status = 'rejected' and coalesce(trim(p_note), '') = '' then raise exception 'Give a reason' using errcode = '23514'; end if;
  update public.stock_requests set status = p_status, handled_by = app.staff_id(), handled_at = now(), handled_note = nullif(trim(p_note), ''), po_id = coalesce(p_po, po_id) where id = r.id;
  perform app.notify_staff(array[r.requested_by], 'stock_request', 'Stock request ' || p_status, coalesce(nullif(trim(p_note), ''), ''), '/pharmacy?tab=requests');
end;
$$;

-- Purchase approval before ordering: a PO leaves draft only once approved by someone else with pharmacy.approve.
alter table public.purchase_orders add column approved_by uuid references public.staff_profiles (id);
alter table public.purchase_orders add column approved_at timestamptz;
create index purchase_orders_approved_by_idx on public.purchase_orders (approved_by);

create or replace function public.approve_purchase_order(p_po uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.purchase_orders;
begin
  select * into v from public.purchase_orders where id = p_po for update;
  if v.id is null then raise exception 'Purchase order not found'; end if;
  perform app.stock_gate(v.branch_id, 'approve');
  if v.status <> 'draft' then raise exception 'Only draft orders are approved' using errcode = '23514'; end if;
  if v.created_by = app.staff_id() and not app.is_super_admin() then raise exception 'Someone other than the person who raised the order must approve it' using errcode = '42501'; end if;
  update public.purchase_orders set approved_by = app.staff_id(), approved_at = now() where id = p_po;
end;
$$;

create or replace function app.purchase_order_approval_gate()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.status = 'draft' and new.status not in ('draft', 'cancelled') and new.approved_at is null then
    raise exception 'This order needs purchase approval (Center Head) before it is sent or received' using errcode = '23514';
  end if;
  -- Editing a draft after approval needs a fresh approval.
  if new.status = 'draft' and new.revision <> old.revision then new.approved_at := null; new.approved_by := null; end if;
  return new;
end;
$$;
create trigger purchase_orders_approval_gate before update on public.purchase_orders for each row execute function app.purchase_order_approval_gate();

-- Receipt verification (SOP 7.3): quantity, product details, batch / expiry and packaging checked.
alter table public.grns add column verification jsonb;
create or replace function public.receive_stock_verified(p_branch uuid, p_vendor uuid, p_po uuid, p_vendor_invoice_no text, p_vendor_invoice_date date,
  p_notes text, p_items jsonb, p_verification jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  k text;
  v_id uuid;
begin
  foreach k in array array['quantity', 'product_details', 'batch_expiry', 'packaging'] loop
    if coalesce((p_verification->>k)::boolean, false) is not true then
      raise exception 'Confirm the receipt check: %', replace(k, '_', ' ') using errcode = '23514';
    end if;
  end loop;
  v_id := public.receive_stock(p_branch, p_vendor, p_po, p_vendor_invoice_no, p_vendor_invoice_date, p_notes, p_items);
  update public.grns set verification = p_verification || jsonb_build_object('by', app.staff_id(), 'at', now()) where id = v_id;
  return v_id;
end;
$$;
revoke execute on function public.receive_stock(uuid, uuid, uuid, text, date, text, jsonb) from authenticated;

-- ───────────── Report an issue (staff rules §11, §12) ─────────────
create table public.staff_issue_reports (
  id            uuid primary key default app.uuid7(),
  business_id   uuid not null references public.businesses (id),
  branch_id     uuid not null references public.branches (id),
  kind          text not null check (kind in ('damage', 'malfunction', 'shortage', 'operational', 'suggestion', 'other')),
  equipment_id  uuid references public.equipment (id),
  product_id    uuid references public.products (id),
  description   text not null check (length(trim(description)) >= 5),
  status        text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
  resolution    text,
  reported_by   uuid not null references public.staff_profiles (id),
  resolved_by   uuid references public.staff_profiles (id),
  created_at    timestamptz not null default now(),
  resolved_at   timestamptz
);
create index staff_issue_reports_branch_idx on public.staff_issue_reports (branch_id, status, created_at desc);
create index staff_issue_reports_business_idx on public.staff_issue_reports (business_id);
create index staff_issue_reports_equipment_idx on public.staff_issue_reports (equipment_id);
create index staff_issue_reports_product_idx on public.staff_issue_reports (product_id);
create index staff_issue_reports_by_idx on public.staff_issue_reports (reported_by);
create index staff_issue_reports_resolved_by_idx on public.staff_issue_reports (resolved_by);

create or replace function public.report_issue(p_branch uuid, p_kind text, p_description text, p_equipment uuid, p_product uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if app.staff_id() is null or p_branch not in (select app.accessible_branch_ids()) then raise exception 'You don''t work at that branch' using errcode = '42501'; end if;
  insert into public.staff_issue_reports (business_id, branch_id, kind, equipment_id, product_id, description, reported_by)
  values ((select business_id from public.branches where id = p_branch), p_branch, p_kind, p_equipment, p_product, trim(p_description), app.staff_id())
  returning id into v_id;
  if p_kind = 'malfunction' and p_equipment is not null then
    perform public.report_equipment_event(p_equipment, 'malfunction', trim(p_description), null, null, null);
  else
    perform app.notify_staff(app.staff_in_role(p_branch, 'branch_manager'), 'issue', initcap(p_kind) || ' reported',
      left(trim(p_description), 140), '/operations?tab=issues');
  end if;
  return v_id;
end;
$$;

create or replace function public.resolve_issue(p_issue uuid, p_status text, p_resolution text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.staff_issue_reports;
begin
  select * into r from public.staff_issue_reports where id = p_issue for update;
  if r.id is null then raise exception 'Issue not found'; end if;
  if not app.has_perm('operations', 'approve') or r.branch_id not in (select app.accessible_branch_ids()) then raise exception 'Only the Center Head resolves issues' using errcode = '42501'; end if;
  if p_status not in ('acknowledged', 'resolved') then raise exception 'Unknown status'; end if;
  if p_status = 'resolved' and coalesce(trim(p_resolution), '') = '' then raise exception 'Say how it was resolved' using errcode = '23514'; end if;
  update public.staff_issue_reports set status = p_status, resolution = coalesce(nullif(trim(p_resolution), ''), resolution),
    resolved_by = case when p_status = 'resolved' then app.staff_id() end, resolved_at = case when p_status = 'resolved' then now() end where id = r.id;
  perform app.notify_staff(array[r.reported_by], 'issue', 'Your report was ' || p_status, coalesce(nullif(trim(p_resolution), ''), ''), '/operations?tab=issues');
end;
$$;

-- ───────────── RLS & grants ─────────────
revoke all on public.checklist_templates, public.checklist_runs, public.checklist_run_items, public.equipment_daily_checks, public.equipment_events,
  public.equipment_due, public.sterilisation_cycles, public.biomedical_waste_logs, public.branch_emergency_contacts, public.stock_requests,
  public.staff_issue_reports from anon;
revoke insert, update, delete, truncate on public.checklist_runs, public.checklist_run_items, public.equipment_daily_checks, public.equipment_events,
  public.stock_requests, public.staff_issue_reports from authenticated;
revoke update, delete, truncate on public.sterilisation_cycles, public.biomedical_waste_logs from authenticated;
revoke delete, truncate on public.checklist_templates, public.branch_emergency_contacts from authenticated;
grant select on public.checklist_templates, public.checklist_runs, public.checklist_run_items, public.equipment_daily_checks, public.equipment_events,
  public.equipment_due, public.sterilisation_cycles, public.biomedical_waste_logs, public.branch_emergency_contacts, public.stock_requests,
  public.staff_issue_reports to authenticated;
grant insert on public.sterilisation_cycles, public.biomedical_waste_logs to authenticated;
grant insert, update on public.checklist_templates, public.branch_emergency_contacts to authenticated;

alter table public.checklist_templates enable row level security;
alter table public.checklist_runs enable row level security;
alter table public.checklist_run_items enable row level security;
alter table public.equipment_daily_checks enable row level security;
alter table public.equipment_events enable row level security;
alter table public.sterilisation_cycles enable row level security;
alter table public.biomedical_waste_logs enable row level security;
alter table public.branch_emergency_contacts enable row level security;
alter table public.stock_requests enable row level security;
alter table public.staff_issue_reports enable row level security;

create policy checklist_templates_select on public.checklist_templates for select to authenticated using (business_id = (select app.staff_business_id()));
create policy checklist_templates_insert on public.checklist_templates for insert to authenticated with check (business_id = (select app.staff_business_id()) and (select app.is_super_admin()));
create policy checklist_templates_update on public.checklist_templates for update to authenticated using (business_id = (select app.staff_business_id()) and (select app.is_super_admin())) with check (business_id = (select app.staff_business_id()));
create policy checklist_runs_select on public.checklist_runs for select to authenticated using (branch_id in (select app.accessible_branch_ids()));
create policy checklist_run_items_select on public.checklist_run_items for select to authenticated using (exists (select 1 from public.checklist_runs r where r.id = run_id));
create policy equipment_daily_checks_select on public.equipment_daily_checks for select to authenticated using (branch_id in (select app.accessible_branch_ids()));
create policy equipment_events_select on public.equipment_events for select to authenticated using (branch_id in (select app.accessible_branch_ids()));
create policy sterilisation_cycles_select on public.sterilisation_cycles for select to authenticated using (branch_id in (select app.accessible_branch_ids()));
create policy sterilisation_cycles_insert on public.sterilisation_cycles for insert to authenticated
  with check (branch_id in (select app.accessible_branch_ids()) and business_id = (select app.staff_business_id()) and recorded_by = (select app.staff_id())
              and ((select app.has_perm('clinical', 'treat')) or (select app.has_perm('operations', 'approve'))));
create policy biomedical_waste_logs_select on public.biomedical_waste_logs for select to authenticated using (branch_id in (select app.accessible_branch_ids()));
create policy biomedical_waste_logs_insert on public.biomedical_waste_logs for insert to authenticated
  with check (branch_id in (select app.accessible_branch_ids()) and business_id = (select app.staff_business_id()) and recorded_by = (select app.staff_id())
              and (select app.has_perm('operations', 'create')));
create policy branch_emergency_contacts_select on public.branch_emergency_contacts for select to authenticated using (branch_id in (select app.accessible_branch_ids()));
create policy branch_emergency_contacts_insert on public.branch_emergency_contacts for insert to authenticated
  with check (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('operations', 'approve')));
create policy branch_emergency_contacts_update on public.branch_emergency_contacts for update to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('operations', 'approve'))) with check (branch_id in (select app.accessible_branch_ids()));
create policy stock_requests_select on public.stock_requests for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and (requested_by = (select app.staff_id()) or (select app.has_perm('pharmacy', 'view'))));
create policy staff_issue_reports_select on public.staff_issue_reports for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and (reported_by = (select app.staff_id()) or (select app.has_perm('operations', 'approve'))));

revoke all on function public.tick_checklist_item(uuid, text, uuid, boolean, text), public.sign_off_checklist(uuid, text),
  public.record_equipment_check(uuid, jsonb, text), public.report_equipment_event(uuid, text, text, text, bigint, date),
  public.request_stock(uuid, jsonb, text), public.handle_stock_request(uuid, text, text, uuid), public.approve_purchase_order(uuid),
  public.receive_stock_verified(uuid, uuid, uuid, text, date, text, jsonb, jsonb), public.report_issue(uuid, text, text, uuid, uuid),
  public.resolve_issue(uuid, text, text) from public, anon;
grant execute on function public.tick_checklist_item(uuid, text, uuid, boolean, text), public.sign_off_checklist(uuid, text),
  public.record_equipment_check(uuid, jsonb, text), public.report_equipment_event(uuid, text, text, text, bigint, date),
  public.request_stock(uuid, jsonb, text), public.handle_stock_request(uuid, text, text, uuid), public.approve_purchase_order(uuid),
  public.receive_stock_verified(uuid, uuid, uuid, text, date, text, jsonb, jsonb), public.report_issue(uuid, text, text, uuid, uuid),
  public.resolve_issue(uuid, text, text) to authenticated;
revoke all on function app.day_close_checklist_gate(), app.treatment_equipment_gate(), app.appointments_equipment_gate(),
  app.purchase_order_approval_gate() from public, anon, authenticated;
