-- 020 · Appointments (M2, plan §4 "006"). Branch-scoped; patients see their own.
-- Overlap is a SOFT limit (Cliniceo allows overlapping bookings to absorb late arrivals/no-shows):
-- the app's slot engine enforces booking.slot_capacity per provider and 1 per room, with a
-- manual-slot override. The database enforces integrity: valid status transitions, same-branch
-- rooms/equipment, approval of past-dated entries, and an append-only status history.

create table public.appointments (
  id                   uuid primary key default app.uuid7(),
  business_id          uuid not null references public.businesses (id),
  branch_id            uuid not null references public.branches (id),
  patient_id           uuid references public.patients (id),
  -- Enquiry-stage holds (tentative/draft) may name a person who isn't registered yet.
  guest_name           text,
  guest_phone          text check (guest_phone is null or guest_phone ~ '^\+[1-9][0-9]{7,14}$'),
  type                 text not null default 'consultation'
                       check (type in ('consultation', 'counselling', 'procedure', 'follow_up')),
  status               text not null default 'scheduled'
                       check (status in ('draft', 'tentative', 'scheduled', 'confirmed', 'checked_in', 'engaged', 'completed', 'no_show', 'cancelled')),
  starts_at            timestamptz not null,
  ends_at              timestamptz not null,
  staff_id             uuid references public.staff_profiles (id),
  assistant_staff_id   uuid references public.staff_profiles (id),
  room_id              uuid references public.rooms (id),
  equipment_id         uuid references public.equipment (id),
  notes                text,
  source               text not null default 'staff'
                       check (source in ('staff', 'portal', 'website', 'phone', 'whatsapp', 'walk_in')),
  needs_approval       boolean not null default false,
  approved_by          uuid references public.staff_profiles (id),
  booked_by            uuid references public.staff_profiles (id),
  checked_in_at        timestamptz,
  engaged_at           timestamptz,
  completed_at         timestamptz,
  cancelled_at         timestamptz,
  cancellation_reason  text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (ends_at > starts_at),
  check (ends_at - starts_at <= interval '16 hours'),
  check (patient_id is not null or (guest_name is not null and status in ('draft', 'tentative', 'cancelled'))),
  check (status <> 'cancelled' or cancellation_reason is not null)
);
create index appointments_branch_time_idx on public.appointments (branch_id, starts_at);
create index appointments_patient_time_idx on public.appointments (patient_id, starts_at);
create index appointments_staff_time_idx on public.appointments (staff_id, starts_at);
create index appointments_room_time_idx on public.appointments (room_id, starts_at);
create index appointments_business_idx on public.appointments (business_id);
create index appointments_assistant_idx on public.appointments (assistant_staff_id);
create index appointments_equipment_idx on public.appointments (equipment_id);
create index appointments_needs_approval_idx on public.appointments (branch_id) where needs_approval;
create index appointments_booked_by_idx on public.appointments (booked_by);
create index appointments_approved_by_idx on public.appointments (approved_by);

create table public.appointment_services (
  appointment_id    uuid not null references public.appointments (id) on delete cascade,
  service_id        uuid not null references public.services (id),
  duration_minutes  integer not null check (duration_minutes > 0),
  primary key (appointment_id, service_id)
);
create index appointment_services_service_idx on public.appointment_services (service_id);

create table public.appointment_status_history (
  id              bigint generated always as identity primary key,
  appointment_id  uuid not null references public.appointments (id) on delete cascade,
  from_status     text,
  to_status       text not null,
  at              timestamptz not null default now(),
  by_staff_id     uuid references public.staff_profiles (id),
  note            text
);
create index appointment_status_history_appt_idx on public.appointment_status_history (appointment_id, at);
create index appointment_status_history_staff_idx on public.appointment_status_history (by_staff_id);

-- ───────────── Status rules ─────────────

/** Allowed status moves. Kept in SQL so every client (app, portal, jobs) obeys the same rules. */
create or replace function app.appointment_transition_allowed(p_from text, p_to text)
returns boolean language sql immutable set search_path = '' as $$
  select case p_from
    when 'draft'      then p_to in ('tentative', 'scheduled', 'confirmed', 'cancelled')
    when 'tentative'  then p_to in ('scheduled', 'confirmed', 'cancelled')
    when 'scheduled'  then p_to in ('confirmed', 'checked_in', 'cancelled', 'no_show')
    when 'confirmed'  then p_to in ('scheduled', 'checked_in', 'cancelled', 'no_show')
    when 'checked_in' then p_to in ('engaged', 'completed', 'cancelled')
    when 'engaged'    then p_to in ('completed')
    when 'no_show'    then p_to in ('scheduled', 'confirmed')
    else false
  end
$$;

create or replace function app.appointments_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_branch_business uuid;
begin
  -- Rooms and equipment must belong to the appointment's branch.
  if new.room_id is not null and not exists (select 1 from public.rooms r where r.id = new.room_id and r.branch_id = new.branch_id) then
    raise exception 'Room belongs to a different branch' using errcode = '23514';
  end if;
  if new.equipment_id is not null and not exists (select 1 from public.equipment e where e.id = new.equipment_id and e.branch_id = new.branch_id) then
    raise exception 'Equipment belongs to a different branch' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    select b.business_id into v_branch_business from public.branches b where b.id = new.branch_id;
    if v_branch_business is distinct from new.business_id then
      raise exception 'Branch belongs to a different business' using errcode = '23514';
    end if;
    new.booked_by := coalesce(app.staff_id(), new.booked_by);
    -- Entries for a time already past need a manager's approval (TrueAtoms "past-dated").
    if new.status <> 'draft' and new.starts_at < now() - interval '30 minutes' and auth.uid() is not null
       and not app.has_perm('appointments', 'approve') then
      new.needs_approval := true;
    end if;
    return new;
  end if;

  -- UPDATE
  if new.branch_id is distinct from old.branch_id or new.business_id is distinct from old.business_id then
    raise exception 'An appointment cannot move to another branch; cancel and rebook' using errcode = '23514';
  end if;

  if new.status is distinct from old.status then
    if not app.appointment_transition_allowed(old.status, new.status) then
      raise exception 'Cannot change an appointment from % to %', old.status, new.status using errcode = '23514';
    end if;
    case new.status
      when 'checked_in' then new.checked_in_at := coalesce(new.checked_in_at, now());
      when 'engaged' then new.engaged_at := coalesce(new.engaged_at, now());
      when 'completed' then new.completed_at := coalesce(new.completed_at, now());
      when 'cancelled' then new.cancelled_at := coalesce(new.cancelled_at, now());
      else null;
    end case;
  end if;

  if (new.starts_at, new.ends_at) is distinct from (old.starts_at, old.ends_at)
     and old.status in ('checked_in', 'engaged', 'completed', 'cancelled') then
    raise exception 'Only upcoming appointments can be rescheduled' using errcode = '23514';
  end if;

  if old.needs_approval and not new.needs_approval then
    if auth.uid() is not null and not app.has_perm('appointments', 'approve') then
      raise exception 'Approving past-dated appointments needs the appointments.approve permission' using errcode = '42501';
    end if;
    new.approved_by := coalesce(app.staff_id(), new.approved_by);
  end if;
  return new;
end;
$$;

create or replace function app.appointments_after_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.appointment_status_history (appointment_id, from_status, to_status, by_staff_id, note)
    values (
      new.id,
      case when tg_op = 'UPDATE' then old.status end,
      new.status,
      app.staff_id(),
      case when new.status = 'cancelled' then new.cancellation_reason end
    );
  end if;
  return null;
end;
$$;

create trigger appointments_before_write before insert or update on public.appointments
  for each row execute function app.appointments_before_write();
create trigger appointments_after_write after insert or update on public.appointments
  for each row execute function app.appointments_after_write();
create trigger appointments_updated_at before update on public.appointments
  for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.appointments
  for each row execute function app.audit_row();

-- ───────────── Grants & RLS ─────────────

revoke all on public.appointments, public.appointment_services, public.appointment_status_history from anon;
revoke all on public.appointment_status_history from authenticated;
grant select, insert, update, delete on public.appointments, public.appointment_services to authenticated;
grant select on public.appointment_status_history to authenticated;

alter table public.appointments enable row level security;
alter table public.appointment_services enable row level security;
alter table public.appointment_status_history enable row level security;

create policy appointments_select on public.appointments for select to authenticated
  using (
    ((select app.has_perm('appointments', 'view')) and branch_id in (select app.accessible_branch_ids()))
    or (patient_id is not null and patient_id = (select app.patient_id()))
  );
create policy appointments_insert on public.appointments for insert to authenticated
  with check (
    (select app.has_perm('appointments', 'create'))
    and business_id = (select app.staff_business_id())
    and branch_id in (select app.accessible_branch_ids())
  );
create policy appointments_update on public.appointments for update to authenticated
  using ((select app.has_perm('appointments', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('appointments', 'edit')) and branch_id in (select app.accessible_branch_ids()));
-- Only unconfirmed drafts can be hard-deleted; real appointments are cancelled (kept for history).
create policy appointments_delete on public.appointments for delete to authenticated
  using (status = 'draft' and (select app.has_perm('appointments', 'create')) and branch_id in (select app.accessible_branch_ids()));

-- Child rows follow the parent's visibility (the subquery is itself filtered by appointments RLS).
create policy appointment_services_select on public.appointment_services for select to authenticated
  using (exists (select 1 from public.appointments a where a.id = appointment_services.appointment_id));
create policy appointment_services_insert on public.appointment_services for insert to authenticated
  with check ((select app.has_perm('appointments', 'create')) and exists (
    select 1 from public.appointments a where a.id = appointment_services.appointment_id and a.branch_id in (select app.accessible_branch_ids())));
create policy appointment_services_update on public.appointment_services for update to authenticated
  using ((select app.has_perm('appointments', 'edit')) and exists (
    select 1 from public.appointments a where a.id = appointment_services.appointment_id and a.branch_id in (select app.accessible_branch_ids())))
  with check ((select app.has_perm('appointments', 'edit')) and exists (
    select 1 from public.appointments a where a.id = appointment_services.appointment_id and a.branch_id in (select app.accessible_branch_ids())));
create policy appointment_services_delete on public.appointment_services for delete to authenticated
  using ((select app.has_perm('appointments', 'edit')) and exists (
    select 1 from public.appointments a where a.id = appointment_services.appointment_id and a.branch_id in (select app.accessible_branch_ids())));

-- History is written only by the trigger.
create policy appointment_status_history_select on public.appointment_status_history for select to authenticated
  using (exists (select 1 from public.appointments a where a.id = appointment_status_history.appointment_id));
