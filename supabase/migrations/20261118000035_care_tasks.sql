-- 035 · Care tasks (work orders between staff) + personal notifications (user request 2026-11-18).
-- A doctor (or manager / front desk / counsellor) hands work to a person or a role in a branch:
--   procedure → technician/therapist, dispense → pharmacist, counselling/quotation → counsellor,
--   investigation / follow-up booking / dues → front desk.
-- The assignee is notified in MAYUR (bell + toast), sees what to do with the patient's clinical
-- context, starts it, and files a report of what was done; the requester is notified with the report.

-- ───────────── Technician role ─────────────
insert into public.roles (key, label, description, sort) values
  ('technician', 'Technician', 'Performs procedures assigned by doctors (laser, PRP, hair-transplant assistance) and records what was done.', 4)
on conflict (key) do nothing;

insert into public.role_permissions (role_key, module, action)
select v.role_key, v.module, a.action
from (values
  ('technician', 'dashboard',    array['view']),
  ('technician', 'appointments', array['view']),
  ('technician', 'patients',     array['view']),
  ('technician', 'clinical',     array['view']),
  ('technician', 'photos',       array['view', 'create']),
  ('technician', 'pharmacy',     array['view', 'consume']),
  ('technician', 'catalog',      array['view']),
  ('doctor',         'tasks', array['create']),
  ('branch_manager', 'tasks', array['create']),
  ('front_desk',     'tasks', array['create']),
  ('counsellor',     'tasks', array['create'])
) as v(role_key, module, actions)
cross join lateral unnest(v.actions) as a(action)
on conflict do nothing;

-- ───────────── Personal notifications ─────────────
create table public.staff_notifications (
  id                  uuid primary key default app.uuid7(),
  business_id         uuid not null references public.businesses (id),
  recipient_staff_id  uuid not null references public.staff_profiles (id),
  kind                text not null check (kind in ('task_assigned', 'task_completed', 'task_cancelled', 'task_updated', 'system')),
  title               text not null,
  body                text,
  link                text,
  created_at          timestamptz not null default now(),
  read_at             timestamptz
);
create index staff_notifications_recipient_idx on public.staff_notifications (recipient_staff_id, created_at desc);
create index staff_notifications_business_idx on public.staff_notifications (business_id);

revoke all on public.staff_notifications from anon, authenticated;
grant select on public.staff_notifications to authenticated;
grant update (read_at) on public.staff_notifications to authenticated;
alter table public.staff_notifications enable row level security;
create policy staff_notifications_select on public.staff_notifications for select to authenticated
  using (recipient_staff_id = (select app.staff_id()));
create policy staff_notifications_update on public.staff_notifications for update to authenticated
  using (recipient_staff_id = (select app.staff_id())) with check (recipient_staff_id = (select app.staff_id()));
alter publication supabase_realtime add table public.staff_notifications;

/** Notify specific staff (skips the actor so nobody is notified about their own action). */
create or replace function app.notify_staff(p_recipients uuid[], p_kind text, p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = '' as $$
  insert into public.staff_notifications (business_id, recipient_staff_id, kind, title, body, link)
  select s.business_id, s.id, p_kind, p_title, p_body, p_link
  from public.staff_profiles s
  where s.id = any(p_recipients) and s.is_active and s.id is distinct from app.staff_id()
$$;

/** Active staff of a role who work in a branch (home or extra branch). */
create or replace function app.staff_in_role(p_branch uuid, p_role text)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(s.id), '{}') from public.staff_profiles s
  where s.is_active and s.role_key = p_role
    and (s.home_branch_id = p_branch or exists (select 1 from public.staff_branches sb where sb.staff_id = s.id and sb.branch_id = p_branch))
$$;

-- ───────────── Care tasks ─────────────
create table public.care_tasks (
  id                  uuid primary key default app.uuid7(),
  business_id         uuid not null references public.businesses (id),
  branch_id           uuid not null references public.branches (id),
  patient_id          uuid references public.patients (id),
  kind                text not null check (kind in ('procedure', 'dispense', 'counselling', 'investigation', 'follow_up', 'billing', 'other')),
  title               text not null check (length(trim(title)) > 0),
  instructions        text,
  -- { service_id?, body_part_ids?: [], steps?: [text], parameters?: [{label, value}] }
  details             jsonb not null default '{}'::jsonb,
  priority            text not null default 'normal' check (priority in ('normal', 'urgent')),
  due_at              timestamptz,
  appointment_id      uuid references public.appointments (id),
  consultation_id     uuid references public.consultations (id),
  prescription_id     uuid references public.prescriptions (id),
  package_session_id  uuid references public.package_instance_sessions (id),
  assigned_staff_id   uuid references public.staff_profiles (id),
  assigned_role       text references public.roles (key),
  status              text not null default 'open' check (status in ('open', 'in_progress', 'done', 'cancelled')),
  -- { notes, steps_done: [text], parameters: [{label, value}], consumables, body_part_ids: [], outcome, complications }
  report              jsonb,
  created_by          uuid references public.staff_profiles (id),
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  started_at          timestamptz,
  started_by          uuid references public.staff_profiles (id),
  completed_at        timestamptz,
  completed_by        uuid references public.staff_profiles (id),
  cancel_reason       text,
  check (assigned_staff_id is not null or assigned_role is not null),
  check (status <> 'cancelled' or cancel_reason is not null)
);
create index care_tasks_branch_status_idx on public.care_tasks (branch_id, status);
create index care_tasks_assignee_idx on public.care_tasks (assigned_staff_id, status);
create index care_tasks_role_idx on public.care_tasks (assigned_role, status);
create index care_tasks_patient_idx on public.care_tasks (patient_id, created_at);
create index care_tasks_business_idx on public.care_tasks (business_id);
create index care_tasks_appointment_idx on public.care_tasks (appointment_id);
create index care_tasks_consultation_idx on public.care_tasks (consultation_id);
create index care_tasks_prescription_idx on public.care_tasks (prescription_id);
create index care_tasks_session_idx on public.care_tasks (package_session_id);
create index care_tasks_created_by_idx on public.care_tasks (created_by);
create index care_tasks_started_by_idx on public.care_tasks (started_by);
create index care_tasks_completed_by_idx on public.care_tasks (completed_by);
create trigger care_tasks_updated_at before update on public.care_tasks for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.care_tasks for each row execute function app.audit_row();

revoke all on public.care_tasks from anon, authenticated;
grant select on public.care_tasks to authenticated;
alter table public.care_tasks enable row level security;
-- Visible to: the assignee, anyone in the assigned role (in an accessible branch), the requester,
-- and staff who manage the branch's work (appointments.edit) or read clinical records.
create policy care_tasks_select on public.care_tasks for select to authenticated
  using (business_id = (select app.staff_business_id()) and branch_id in (select app.accessible_branch_ids()) and (
    assigned_staff_id = (select app.staff_id())
    or assigned_role = (select app.staff_role())
    or created_by = (select app.staff_id())
    or (select app.has_perm('appointments', 'edit'))
    or (select app.has_perm('clinical', 'view'))));
alter publication supabase_realtime add table public.care_tasks;

create or replace function app.task_recipients(t public.care_tasks)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select case when t.assigned_staff_id is not null then array[t.assigned_staff_id] else app.staff_in_role(t.branch_id, t.assigned_role) end
$$;

create or replace function app.task_actor_can_work(t public.care_tasks)
returns boolean language sql stable security definer set search_path = '' as $$
  select t.branch_id in (select app.accessible_branch_ids()) and (
    t.assigned_staff_id = app.staff_id()
    or (t.assigned_staff_id is null and t.assigned_role = app.staff_role())
    or app.is_super_admin())
$$;

/**
 * Creates a task. p: { branch_id, patient_id?, kind, title, instructions?, details?, priority?, due_at?,
 *   appointment_id?, consultation_id?, prescription_id?, package_session_id?, assigned_staff_id?, assigned_role? }
 */
create or replace function public.create_care_task(p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_branch uuid := (p->>'branch_id')::uuid;
  v_business uuid;
  v_id uuid;
  v_t public.care_tasks;
  v_patient text;
begin
  if not app.has_perm('tasks', 'create') then raise exception 'You can''t assign tasks' using errcode = '42501'; end if;
  if v_branch not in (select app.accessible_branch_ids()) then raise exception 'You don''t have access to this branch' using errcode = '42501'; end if;
  select business_id into v_business from public.branches where id = v_branch;
  if p->>'patient_id' is not null and not exists (select 1 from public.patients where id = (p->>'patient_id')::uuid and business_id = v_business) then
    raise exception 'Patient not found';
  end if;
  if p->>'assigned_staff_id' is not null and not exists (
      select 1 from public.staff_profiles where id = (p->>'assigned_staff_id')::uuid and business_id = v_business and is_active) then
    raise exception 'Unknown staff member';
  end if;

  insert into public.care_tasks (business_id, branch_id, patient_id, kind, title, instructions, details, priority, due_at,
    appointment_id, consultation_id, prescription_id, package_session_id, assigned_staff_id, assigned_role, created_by)
  values (v_business, v_branch, (p->>'patient_id')::uuid, coalesce(p->>'kind', 'other'), trim(p->>'title'), nullif(trim(p->>'instructions'), ''),
    coalesce(p->'details', '{}'::jsonb), coalesce(p->>'priority', 'normal'), (p->>'due_at')::timestamptz,
    (p->>'appointment_id')::uuid, (p->>'consultation_id')::uuid, (p->>'prescription_id')::uuid, (p->>'package_session_id')::uuid,
    (p->>'assigned_staff_id')::uuid, nullif(p->>'assigned_role', ''), app.staff_id())
  returning * into v_t;

  select full_name into v_patient from public.patients where id = v_t.patient_id;
  perform app.notify_staff(app.task_recipients(v_t), 'task_assigned',
    case when v_t.priority = 'urgent' then 'Urgent: ' else '' end || v_t.title,
    concat_ws(' · ', v_patient, (select full_name from public.staff_profiles where id = v_t.created_by) || ' assigned this'),
    '/tasks/' || v_t.id);
  return v_t.id;
end;
$$;

create or replace function public.start_care_task(p_task uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.care_tasks;
begin
  select * into v from public.care_tasks where id = p_task for update;
  if v.id is null then raise exception 'Task not found'; end if;
  if not app.task_actor_can_work(v) then raise exception 'This task isn''t assigned to you' using errcode = '42501'; end if;
  if v.status <> 'open' then raise exception 'This task is already %', replace(v.status, '_', ' ') using errcode = '23514'; end if;
  -- Taking a role task assigns it to the person who starts it.
  update public.care_tasks set status = 'in_progress', started_at = now(), started_by = app.staff_id(),
    assigned_staff_id = coalesce(assigned_staff_id, app.staff_id())
   where id = p_task;
end;
$$;

/** Files the report and closes the task; the requester is notified. */
create or replace function public.complete_care_task(p_task uuid, p_report jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.care_tasks;
  v_patient text;
begin
  select * into v from public.care_tasks where id = p_task for update;
  if v.id is null then raise exception 'Task not found'; end if;
  if not app.task_actor_can_work(v) then raise exception 'This task isn''t assigned to you' using errcode = '42501'; end if;
  if v.status in ('done', 'cancelled') then raise exception 'This task is already %', v.status using errcode = '23514'; end if;
  if jsonb_typeof(p_report) <> 'object' then raise exception 'Invalid report'; end if;
  update public.care_tasks set status = 'done', report = p_report, completed_at = now(), completed_by = app.staff_id(),
    started_at = coalesce(started_at, now()), started_by = coalesce(started_by, app.staff_id()),
    assigned_staff_id = coalesce(assigned_staff_id, app.staff_id())
   where id = p_task;
  select full_name into v_patient from public.patients where id = v.patient_id;
  perform app.notify_staff(array[v.created_by], 'task_completed', 'Done: ' || v.title,
    concat_ws(' · ', v_patient, (select full_name from public.staff_profiles where id = app.staff_id()) || ' filed the report'),
    '/tasks/' || v.id);
end;
$$;

create or replace function public.cancel_care_task(p_task uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.care_tasks;
begin
  select * into v from public.care_tasks where id = p_task for update;
  if v.id is null then raise exception 'Task not found'; end if;
  if not (v.created_by = app.staff_id() or app.has_perm('appointments', 'edit') or app.is_super_admin()) then
    raise exception 'Only the requester or a manager can cancel this task' using errcode = '42501';
  end if;
  if v.status in ('done', 'cancelled') then raise exception 'This task is already %', v.status using errcode = '23514'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Give a reason' using errcode = '23514'; end if;
  update public.care_tasks set status = 'cancelled', cancel_reason = trim(p_reason) where id = p_task;
  perform app.notify_staff(app.task_recipients(v), 'task_cancelled', 'Cancelled: ' || v.title, trim(p_reason), '/tasks/' || v.id);
end;
$$;

create or replace function public.reassign_care_task(p_task uuid, p_staff uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.care_tasks;
begin
  select * into v from public.care_tasks where id = p_task for update;
  if v.id is null then raise exception 'Task not found'; end if;
  if not (v.created_by = app.staff_id() or app.has_perm('appointments', 'edit') or app.is_super_admin()) then
    raise exception 'Only the requester or a manager can reassign this task' using errcode = '42501';
  end if;
  if v.status in ('done', 'cancelled') then raise exception 'This task is already %', v.status using errcode = '23514'; end if;
  if p_staff is null and coalesce(p_role, '') = '' then raise exception 'Choose a person or a role' using errcode = '23514'; end if;
  update public.care_tasks set assigned_staff_id = p_staff, assigned_role = nullif(p_role, ''), status = 'open', started_at = null, started_by = null
   where id = p_task returning * into v;
  perform app.notify_staff(app.task_recipients(v), 'task_assigned', v.title,
    (select full_name from public.patients where id = v.patient_id), '/tasks/' || v.id);
end;
$$;

revoke all on function public.create_care_task(jsonb), public.start_care_task(uuid), public.complete_care_task(uuid, jsonb),
  public.cancel_care_task(uuid, text), public.reassign_care_task(uuid, uuid, text) from public, anon;
grant execute on function public.create_care_task(jsonb), public.start_care_task(uuid), public.complete_care_task(uuid, jsonb),
  public.cancel_care_task(uuid, text), public.reassign_care_task(uuid, uuid, text) to authenticated;
revoke all on function app.notify_staff(uuid[], text, text, text, text), app.staff_in_role(uuid, text),
  app.task_recipients(public.care_tasks), app.task_actor_can_work(public.care_tasks) from public, anon;
