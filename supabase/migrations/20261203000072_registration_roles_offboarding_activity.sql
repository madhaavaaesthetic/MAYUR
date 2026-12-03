-- 3 Dec 2026: fixes from the QA round of 2 Dec, plus the client's decisions on roles, payroll,
-- staff offboarding and the activity log.
--
-- 1. Patient registration was broken for everyone except super admins (since 069): INSERT … RETURNING
--    is checked against the SELECT policy, which needed a patient_branches row that the AFTER trigger
--    had not written yet. A patient registered at one of your branches is now always visible to you.
-- 2. Center Head may create and manage every role below her (Admin / HR, Accountant, …), in her own
--    center(s) only. Admin / HR still can't create Center Heads or Accountants. Nobody but a super admin
--    can change the role of, deactivate or remove a person they could not have created
--    (closes "HR demotes a Center Head": the old WITH CHECK only looked at the new role).
-- 3. Center Head sees payroll (salaries, cycles, payslips) of her center's staff (payroll.view; the
--    payroll tables are already filtered by branch).
-- 4. Offboarding: employment status (active / suspended / resigned / left / terminated) with the
--    reason, remarks, effective date and who recorded it. Only super admins and Center Heads
--    (staff.remove) may change it.
-- 5. Activity log: everyone reads their own entries; a Center Head reads the entries of her center's
--    staff (activity.center); super admin reads everything. More tables are now logged.

-- ───────────────────────── 1. Patient registration ─────────────────────────

drop policy patients_staff_select on public.patients;
create policy patients_staff_select on public.patients for select to authenticated
  using (
    business_id = (select app.staff_business_id())
    and (select app.has_perm('patients', 'view'))
    and ((select app.is_super_admin())
         or registered_branch_id in (select app.accessible_branch_ids())
         or id in (select app.visible_patient_ids()))
  );

drop policy patients_update on public.patients;
create policy patients_update on public.patients for update to authenticated
  using (
    business_id = (select app.staff_business_id())
    and (select app.has_perm('patients', 'edit'))
    and ((select app.is_super_admin())
         or registered_branch_id in (select app.accessible_branch_ids())
         or id in (select app.visible_patient_ids()))
  )
  with check (
    business_id = (select app.staff_business_id())
    and ((select app.is_super_admin())
         or registered_branch_id in (select app.accessible_branch_ids())
         or id in (select app.visible_patient_ids()))
  );

-- ───────────────────────── 2. Roles a person may assign ─────────────────────────

create or replace function app.assignable_role(p_role text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when app.is_super_admin() then true
    when app.staff_role() = 'branch_manager' then p_role not in ('super_admin', 'branch_manager')
    else p_role not in ('super_admin', 'branch_manager', 'accountant')
  end
$$;
revoke all on function app.assignable_role(text) from public, anon;
grant execute on function app.assignable_role(text) to authenticated, service_role;

drop policy staff_profiles_insert on public.staff_profiles;
create policy staff_profiles_insert on public.staff_profiles for insert to authenticated
  with check (
    (select app.has_perm('staff', 'create'))
    and business_id = (select app.staff_business_id())
    and home_branch_id in (select app.accessible_branch_ids())
    and app.assignable_role(role_key)
  );

drop policy staff_profiles_update on public.staff_profiles;
create policy staff_profiles_update on public.staff_profiles for update to authenticated
  using (
    (select app.has_perm('staff', 'edit'))
    and home_branch_id in (select app.accessible_branch_ids())
  )
  with check (
    business_id = (select app.staff_business_id())
    and home_branch_id in (select app.accessible_branch_ids())
    and (app.assignable_role(role_key)
         or (id = (select app.staff_id()) and role_key = (select app.staff_role())))
  );

-- ───────────────────────── 4. Offboarding columns ─────────────────────────

alter table public.staff_profiles
  add column employment_status text not null default 'active'
    check (employment_status in ('active', 'suspended', 'resigned', 'left', 'terminated')),
  add column exit_reason text check (exit_reason is null or length(exit_reason) <= 500),
  add column exit_remarks text check (exit_remarks is null or length(exit_remarks) <= 4000),
  add column exit_effective_on date,
  add column exit_recorded_by uuid references public.staff_profiles (id) on delete set null,
  add column exit_recorded_at timestamptz;

-- Existing inactive profiles were switched off with the old Deactivate button: record them as "left".
update public.staff_profiles set employment_status = 'left' where not is_active;

-- Who may change a role, switch a profile on/off or change the employment status. Writes from the
-- service role / SQL console (no staff in the session) are not checked.
create or replace function app.staff_profile_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := app.staff_id();
begin
  if v_me is null or app.is_super_admin() then return new; end if;

  if new.role_key is distinct from old.role_key and not (app.assignable_role(old.role_key) and app.assignable_role(new.role_key)) then
    raise exception 'You can''t change this person''s role' using errcode = '42501';
  end if;

  if (new.is_active is distinct from old.is_active or new.employment_status is distinct from old.employment_status) then
    if old.id = v_me then
      raise exception 'You can''t change your own employment status' using errcode = '42501';
    end if;
    if not app.has_perm('staff', 'remove') or not app.assignable_role(old.role_key) then
      raise exception 'Only a super admin or the Center Head can remove or reinstate this person' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger staff_profile_guard before update on public.staff_profiles
  for each row execute function app.staff_profile_guard();

-- ───────────────────────── 3 / 4 / 5. Permissions ─────────────────────────

insert into public.role_permissions (role_key, module, action) values
  ('branch_manager', 'payroll', 'view'),
  ('branch_manager', 'staff', 'remove'),
  ('branch_manager', 'activity', 'center')
on conflict do nothing;

-- ───────────────────────── 5. Activity log ─────────────────────────

-- Staff of the signed-in person's center(s): home or extra branch is one of theirs (super admins excluded).
create or replace function app.center_staff_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select sp.id from public.staff_profiles sp
  where sp.business_id = app.staff_business_id()
    and sp.role_key <> 'super_admin'
    and (sp.home_branch_id in (select app.accessible_branch_ids())
         or exists (select 1 from public.staff_branches sb
                    where sb.staff_id = sp.id and sb.branch_id in (select app.accessible_branch_ids())))
$$;
revoke all on function app.center_staff_ids() from public, anon;
grant execute on function app.center_staff_ids() to authenticated, service_role;

drop policy audit_logs_select on public.audit_logs;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (
    (business_id is null or business_id = (select app.staff_business_id()))
    and (
      (select app.is_super_admin())
      or actor_staff_id = (select app.staff_id())
      or ((select app.has_perm('activity', 'center'))
          and actor_staff_id in (select app.center_staff_ids())
          and (branch_id is null or branch_id in (select app.accessible_branch_ids())))
    )
  );

create index if not exists audit_logs_actor_at_idx on public.audit_logs (actor_staff_id, at desc);
create index if not exists audit_logs_branch_at_idx on public.audit_logs (branch_id, at desc);

-- Log the day-to-day work that wasn't logged yet.
do $$
declare t text;
begin
  foreach t in array array[
    'staff_attendance', 'leave_requests', 'shift_change_requests', 'staff_off_days', 'staff_checklists',
    'staff_conduct_notes', 'staff_targets', 'training_records', 'sop_acknowledgements', 'staff_issue_reports',
    'checklist_runs', 'day_close_checks', 'enquiry_activities', 'patient_feedback',
    'equipment_daily_checks', 'equipment_events', 'sterilisation_cycles', 'biomedical_waste_logs',
    'audits', 'audit_observations', 'audit_templates', 'checklist_templates', 'sop_documents',
    'stock_adjustments', 'stock_issues', 'stock_requests', 'vendors', 'product_categories', 'service_categories',
    'rx_templates', 'invoice_revisions', 'photo_exports'
  ] loop
    if not exists (select 1 from pg_trigger where tgrelid = format('public.%I', t)::regclass and tgname = 'audit') then
      execute format('create trigger audit after insert or update or delete on public.%I for each row execute function app.audit_row()', t);
    end if;
  end loop;
end $$;

-- ───────────────────────── 6. Doctor booked at two branches at once ─────────────────────────
-- Booking only counted the doctor's appointments at the branch being booked. A doctor who works at two
-- branches could be booked at both for the same time. Staff can't read other branches' appointments,
-- so this returns just the busy times (no patient, no branch) for one provider.
create or replace function public.staff_busy_elsewhere(p_staff uuid, p_branch uuid, p_from timestamptz, p_to timestamptz)
returns table (starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select a.starts_at, a.ends_at
  from public.appointments a
  where (app.staff_id() is not null or (select auth.role()) = 'service_role')
    and a.staff_id = p_staff
    and a.branch_id <> p_branch
    and a.business_id = (select s.business_id from public.staff_profiles s where s.id = p_staff)
    and (app.staff_id() is null or a.business_id = app.staff_business_id())
    and a.status in ('tentative', 'scheduled', 'confirmed', 'checked_in', 'engaged', 'completed')
    and a.starts_at < p_to and a.ends_at > p_from
$$;
revoke all on function public.staff_busy_elsewhere(uuid, uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.staff_busy_elsewhere(uuid, uuid, timestamptz, timestamptz) to authenticated, service_role;

-- ───────────────────────── 7. Tasks go only to people who work at the task's branch ─────────────────────────
-- The consult "Hand off → Send to" list offered staff of other branches; the task was created and emailed,
-- but the person couldn't open it (other branch) so it stayed open forever.
create or replace function app.works_at_branch(p_staff uuid, p_branch uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff_profiles s
    where s.id = p_staff and s.is_active
      and (s.role_key = 'super_admin' or s.home_branch_id = p_branch
           or exists (select 1 from public.staff_branches sb where sb.staff_id = s.id and sb.branch_id = p_branch)))
$$;
revoke all on function app.works_at_branch(uuid, uuid) from public, anon;
grant execute on function app.works_at_branch(uuid, uuid) to authenticated, service_role;

do $patch$
declare def text;
begin
  select pg_get_functiondef('public.create_care_task(jsonb)'::regprocedure) into def;
  if position($q$business_id = v_business and is_active) then$q$ in def) = 0 then raise exception 'create_care_task: patch text not found'; end if;
  def := replace(def,
    $q$business_id = v_business and is_active) then
    raise exception 'Unknown staff member';$q$,
    $q$business_id = v_business and is_active) then
    raise exception 'Unknown staff member';
  end if;
  if p->>'assigned_staff_id' is not null and not app.works_at_branch((p->>'assigned_staff_id')::uuid, v_branch) then
    raise exception 'That person doesn''t work at this branch' using errcode = '23514';$q$);
  execute def;

  select pg_get_functiondef('public.reassign_care_task(uuid, uuid, text)'::regprocedure) into def;
  if position($q$raise exception 'Choose a person or a role' using errcode = '23514'; end if;$q$ in def) = 0 then raise exception 'reassign_care_task: patch text not found'; end if;
  def := replace(def,
    $q$raise exception 'Choose a person or a role' using errcode = '23514'; end if;$q$,
    $q$raise exception 'Choose a person or a role' using errcode = '23514'; end if;
  if p_staff is not null and not app.works_at_branch(p_staff, v.branch_id) then
    raise exception 'That person doesn''t work at this branch' using errcode = '23514';
  end if;$q$);
  execute def;
end
$patch$;

-- ───────────────────────── 8. Receiving branch sees the batch it is being sent ─────────────────────────
-- Batches are filtered by branch, so the receiving branch saw "batch -" on an incoming transfer.
create policy product_batches_incoming_transfer_select on public.product_batches for select to authenticated
  using (exists (
    select 1 from public.stock_transfer_lines l
    join public.stock_transfers t on t.id = l.transfer_id
    where l.batch_id = product_batches.id and t.to_branch_id in (select app.accessible_branch_ids())));

-- ───────────────────────── 9. Day close: visits checked in but never completed ─────────────────────────
-- A patient checked in (or in treatment) and never completed was invisible at day close: no invoice was
-- expected because the visit wasn't "completed". Now the financial closure lists and blocks on them.
do $patch$
declare def text;
begin
  select pg_get_functiondef('public.prepare_day_close(uuid, date, jsonb)'::regprocedure) into def;
  if position($q$  if (v_fig->>'unbilled_visits')::int > 0 then$q$ in def) = 0 then raise exception 'prepare_day_close: patch text not found'; end if;
  def := replace(def, $q$  if (v_fig->>'unbilled_visits')::int > 0 then$q$,
    $q$  if exists (select 1 from public.appointments a
             where a.branch_id = p_branch and a.status in ('checked_in', 'engaged')
               and app.branch_date(p_branch, a.starts_at) = p_day) then
    raise exception 'Some visits on this day were checked in but never completed. Complete them (or record what happened) before the closure.' using errcode = '23514';
  end if;
  if (v_fig->>'unbilled_visits')::int > 0 then$q$);
  execute def;
end
$patch$;
