-- 031 · Sold packages (plan §4 "007", PRD §6.5): a package line on an invoice activates a package
-- instance whose sessions are planned from the package's session plan (gap days). Sessions are
-- booked as appointments; the appointment's status drives the session (completed → done,
-- cancelled/no-show → free to rebook). Planning math lives in lib/packages.ts; the database checks
-- and stores. Writes only through the functions below; every change is logged in package_adjustments.

create table public.package_instances (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  branch_id        uuid not null references public.branches (id),
  patient_id       uuid not null references public.patients (id),
  package_id       uuid not null references public.packages (id),
  invoice_item_id  uuid unique references public.invoice_items (id),
  name             text not null,
  total_sessions   integer not null check (total_sessions between 1 and 100),
  price_paise      bigint not null default 0 check (price_paise >= 0),
  start_date       date not null,
  valid_till       date,
  status           text not null default 'active' check (status in ('active', 'paused', 'completed', 'discontinued')),
  notes            text,
  sold_by          uuid references public.staff_profiles (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index package_instances_patient_idx on public.package_instances (patient_id);
create index package_instances_branch_idx on public.package_instances (branch_id, status);
create index package_instances_business_idx on public.package_instances (business_id);
create index package_instances_package_idx on public.package_instances (package_id);
create index package_instances_sold_by_idx on public.package_instances (sold_by);

create table public.package_instance_sessions (
  id              uuid primary key default app.uuid7(),
  instance_id     uuid not null references public.package_instances (id),
  seq             integer not null check (seq >= 1),
  name            text not null,
  planned_date    date,
  appointment_id  uuid unique references public.appointments (id),
  status          text not null default 'pending' check (status in ('pending', 'scheduled', 'completed', 'missed', 'cancelled')),
  completed_at    timestamptz,
  completed_by    uuid references public.staff_profiles (id),
  notes           text,
  unique (instance_id, seq),
  check ((status = 'scheduled') = (appointment_id is not null) or status = 'completed')
);
create index package_instance_sessions_planned_idx on public.package_instance_sessions (planned_date) where status in ('pending', 'missed');
create index package_instance_sessions_completed_by_idx on public.package_instance_sessions (completed_by);

create table public.package_instance_session_services (
  session_id  uuid not null references public.package_instance_sessions (id) on delete cascade,
  service_id  uuid not null references public.services (id),
  primary key (session_id, service_id)
);
create index package_instance_session_services_service_idx on public.package_instance_session_services (service_id);

create table public.package_adjustments (
  id           bigint generated always as identity primary key,
  instance_id  uuid not null references public.package_instances (id),
  kind         text not null check (kind in ('activate', 'reschedule', 'book', 'complete', 'pause', 'resume', 'discontinue', 'extend', 'note')),
  detail       jsonb not null default '{}'::jsonb,
  by_staff_id  uuid references public.staff_profiles (id),
  at           timestamptz not null default now()
);
create index package_adjustments_instance_idx on public.package_adjustments (instance_id, at);
create index package_adjustments_staff_idx on public.package_adjustments (by_staff_id);

create trigger package_instances_updated_at before update on public.package_instances for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.package_instances for each row execute function app.audit_row();

-- ───────────── Helpers ─────────────

create or replace function app.package_gate(p_instance uuid, p_module text, p_action text)
returns public.package_instances language plpgsql stable security definer set search_path = '' as $$
declare
  v public.package_instances;
begin
  select * into v from public.package_instances where id = p_instance;
  if v.id is null then raise exception 'Package not found'; end if;
  if not app.has_perm(p_module, p_action) or v.branch_id not in (select app.accessible_branch_ids()) then
    raise exception 'You don''t have permission to change this package' using errcode = '42501';
  end if;
  return v;
end;
$$;

/** Marks the package completed when every non-cancelled session is done (and back to active if not). */
create or replace function app.package_refresh_status(p_instance uuid)
returns void language sql security definer set search_path = '' as $$
  update public.package_instances i
     set status = case
       when not exists (select 1 from public.package_instance_sessions s where s.instance_id = i.id and s.status not in ('completed', 'cancelled')) then 'completed'
       when i.status = 'completed' then 'active'
       else i.status end
   where i.id = p_instance and i.status in ('active', 'completed')
$$;

-- ───────────── Write API ─────────────

/**
 * Activates the package sold on an invoice line. p_sessions comes from lib/packages.ts planSessions:
 * [{ seq, name, planned_date, service_ids: [uuid] }]. Idempotent per invoice line.
 */
create or replace function public.activate_package(p_invoice_item uuid, p_start date, p_sessions jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_item public.invoice_items;
  v_inv public.invoices;
  v_pkg public.packages;
  v_staff uuid;
  v_id uuid;
  v_sess uuid;
  s jsonb;
begin
  select id into v_id from public.package_instances where invoice_item_id = p_invoice_item;
  if v_id is not null then return v_id; end if;
  select * into v_item from public.invoice_items where id = p_invoice_item;
  if v_item.id is null or v_item.kind <> 'package' or v_item.ref_id is null then raise exception 'Not a package line'; end if;
  select * into v_inv from public.invoices where id = v_item.invoice_id;
  if v_inv.status = 'void' then raise exception 'The invoice is void' using errcode = '23514'; end if;
  v_staff := app.billing_gate(v_inv.branch_id, 'create');
  select * into v_pkg from public.packages where id = v_item.ref_id and business_id = v_inv.business_id;
  if v_pkg.id is null then raise exception 'Package not found'; end if;
  if jsonb_typeof(p_sessions) <> 'array' or jsonb_array_length(p_sessions) <> v_pkg.total_sessions * greatest(1, v_item.qty::int) then
    raise exception 'Session plan doesn''t match the package' using errcode = '23514';
  end if;

  insert into public.package_instances (business_id, branch_id, patient_id, package_id, invoice_item_id, name, total_sessions,
    price_paise, start_date, valid_till, sold_by)
  values (v_inv.business_id, v_inv.branch_id, v_inv.patient_id, v_pkg.id, p_invoice_item, v_pkg.name, jsonb_array_length(p_sessions),
    v_item.total_paise, p_start, case when v_pkg.validity_days is not null then p_start + v_pkg.validity_days end, v_staff)
  returning id into v_id;

  for s in select * from jsonb_array_elements(p_sessions) loop
    insert into public.package_instance_sessions (instance_id, seq, name, planned_date)
    values (v_id, (s->>'seq')::int, coalesce(nullif(trim(s->>'name'), ''), 'Session ' || (s->>'seq')), (s->>'planned_date')::date)
    returning id into v_sess;
    insert into public.package_instance_session_services (session_id, service_id)
    select v_sess, sv.id from public.services sv
    where sv.id in (select (jsonb_array_elements_text(coalesce(s->'service_ids', '[]'::jsonb)))::uuid) and sv.business_id = v_inv.business_id;
  end loop;

  insert into public.package_adjustments (instance_id, kind, detail, by_staff_id)
  values (v_id, 'activate', jsonb_build_object('invoice', v_inv.number, 'start', p_start), v_staff);
  return v_id;
end;
$$;

/** Applies new planned dates (from lib/packages.ts reschedulePlan) to unbooked, unfinished sessions. */
create or replace function public.reschedule_package_sessions(p_instance uuid, p_changes jsonb, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.package_instances := app.package_gate(p_instance, 'appointments', 'edit');
  c jsonb;
  n int := 0;
begin
  if v.status in ('completed', 'discontinued') then raise exception 'This package is %', v.status using errcode = '23514'; end if;
  for c in select * from jsonb_array_elements(p_changes) loop
    update public.package_instance_sessions set planned_date = (c->>'planned_date')::date
     where instance_id = p_instance and seq = (c->>'seq')::int and status in ('pending', 'missed');
    if not found then raise exception 'Session % is booked or done and can''t be moved here', c->>'seq' using errcode = '23514'; end if;
    n := n + 1;
  end loop;
  insert into public.package_adjustments (instance_id, kind, detail, by_staff_id)
  values (p_instance, 'reschedule', jsonb_build_object('changes', p_changes, 'reason', nullif(trim(p_reason), '')), app.staff_id());
end;
$$;

/** Links a booked appointment to a session (same patient). */
create or replace function public.link_session_appointment(p_session uuid, p_appointment uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_s public.package_instance_sessions;
  v public.package_instances;
  v_appt public.appointments;
begin
  select * into v_s from public.package_instance_sessions where id = p_session for update;
  if v_s.id is null then raise exception 'Session not found'; end if;
  v := app.package_gate(v_s.instance_id, 'appointments', 'create');
  select * into v_appt from public.appointments where id = p_appointment;
  if v_appt.id is null or v_appt.patient_id <> v.patient_id then raise exception 'Appointment is for a different patient' using errcode = '23514'; end if;
  if v_s.status not in ('pending', 'missed') then raise exception 'This session is already booked or done' using errcode = '23514'; end if;
  update public.package_instance_sessions
     set appointment_id = p_appointment, status = 'scheduled',
         planned_date = (v_appt.starts_at at time zone coalesce((select timezone from public.branches where id = v_appt.branch_id), 'Asia/Kolkata'))::date
   where id = p_session;
  insert into public.package_adjustments (instance_id, kind, detail, by_staff_id)
  values (v.id, 'book', jsonb_build_object('seq', v_s.seq, 'appointment', v_appt.ref), app.staff_id());
end;
$$;

/** Marks a session done without an appointment link (e.g. done during another visit). */
create or replace function public.complete_package_session(p_session uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_s public.package_instance_sessions;
  v public.package_instances;
begin
  select * into v_s from public.package_instance_sessions where id = p_session for update;
  if v_s.id is null then raise exception 'Session not found'; end if;
  v := app.package_gate(v_s.instance_id, 'appointments', 'edit');
  if v_s.status = 'completed' then raise exception 'Already completed' using errcode = '23514'; end if;
  if v.status <> 'active' then raise exception 'This package is %', v.status using errcode = '23514'; end if;
  update public.package_instance_sessions set status = 'completed', completed_at = now(), completed_by = app.staff_id(),
    notes = coalesce(nullif(trim(p_note), ''), notes)
   where id = p_session;
  insert into public.package_adjustments (instance_id, kind, detail, by_staff_id)
  values (v.id, 'complete', jsonb_build_object('seq', v_s.seq, 'note', nullif(trim(p_note), '')), app.staff_id());
  perform app.package_refresh_status(v.id);
end;
$$;

/** Pause / resume (front desk) or discontinue (manager). */
create or replace function public.set_package_status(p_instance uuid, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.package_instances;
begin
  if p_status = 'discontinued' then v := app.package_gate(p_instance, 'billing', 'approve');
  elsif p_status in ('paused', 'active') then v := app.package_gate(p_instance, 'appointments', 'edit');
  else raise exception 'Unknown status'; end if;
  if v.status in ('completed', 'discontinued') then raise exception 'This package is already %', v.status using errcode = '23514'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason' using errcode = '23514'; end if;
  update public.package_instances set status = p_status where id = p_instance;
  insert into public.package_adjustments (instance_id, kind, detail, by_staff_id)
  values (p_instance, case p_status when 'paused' then 'pause' when 'active' then 'resume' else 'discontinue' end,
          jsonb_build_object('reason', trim(p_reason)), app.staff_id());
end;
$$;

-- Appointment status drives its linked session.
create or replace function app.package_session_follow_appointment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_s public.package_instance_sessions;
begin
  if new.status is not distinct from old.status then return new; end if;
  select * into v_s from public.package_instance_sessions where appointment_id = new.id;
  if v_s.id is null then return new; end if;
  if new.status = 'completed' then
    update public.package_instance_sessions set status = 'completed', completed_at = now(), completed_by = app.staff_id() where id = v_s.id;
    perform app.package_refresh_status(v_s.instance_id);
  elsif new.status in ('cancelled', 'no_show') and v_s.status <> 'completed' then
    update public.package_instance_sessions set status = case new.status when 'no_show' then 'missed' else 'pending' end, appointment_id = null where id = v_s.id;
    insert into public.package_adjustments (instance_id, kind, detail)
    values (v_s.instance_id, 'note', jsonb_build_object('seq', v_s.seq, 'appointment', new.ref, 'status', new.status));
  end if;
  return new;
end;
$$;
create trigger package_session_follow after update of status on public.appointments
  for each row execute function app.package_session_follow_appointment();

-- ───────────── Grants & RLS ─────────────

revoke all on public.package_instances, public.package_instance_sessions, public.package_instance_session_services, public.package_adjustments from anon, authenticated;
grant select on public.package_instances, public.package_instance_sessions, public.package_instance_session_services, public.package_adjustments to authenticated;
alter table public.package_instances enable row level security;
alter table public.package_instance_sessions enable row level security;
alter table public.package_instance_session_services enable row level security;
alter table public.package_adjustments enable row level security;

create policy package_instances_select on public.package_instances for select to authenticated
  using (((select app.has_perm('patients', 'view')) and branch_id in (select app.accessible_branch_ids()))
         or patient_id = (select app.patient_id()));
create policy package_instance_sessions_select on public.package_instance_sessions for select to authenticated
  using (exists (select 1 from public.package_instances i where i.id = package_instance_sessions.instance_id));
create policy package_instance_session_services_select on public.package_instance_session_services for select to authenticated
  using (exists (select 1 from public.package_instance_sessions s where s.id = package_instance_session_services.session_id));
create policy package_adjustments_select on public.package_adjustments for select to authenticated
  using ((select app.has_perm('patients', 'view')) and exists (select 1 from public.package_instances i where i.id = package_adjustments.instance_id));

revoke all on function public.activate_package(uuid, date, jsonb), public.reschedule_package_sessions(uuid, jsonb, text),
  public.link_session_appointment(uuid, uuid), public.complete_package_session(uuid, text), public.set_package_status(uuid, text, text) from public, anon;
grant execute on function public.activate_package(uuid, date, jsonb), public.reschedule_package_sessions(uuid, jsonb, text),
  public.link_session_appointment(uuid, uuid), public.complete_package_session(uuid, text), public.set_package_status(uuid, text, text) to authenticated;
revoke all on function app.package_gate(uuid, text, text), app.package_refresh_status(uuid) from public, anon;
