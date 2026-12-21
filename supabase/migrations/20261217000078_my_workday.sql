-- 17 Dec 2026: everything the top bar and sidebar need to nudge the signed-in person (start-of-day cards,
-- new tasks, attention dots) in ONE call. The app used to send 14 small queries per page; a Worker opens
-- at most 6 connections at a time, so they queued in waves of long round trips to the database.
--
-- SECURITY INVOKER (the default): runs as the signed-in user, so row-level security decides what each
-- part returns, exactly as the separate queries did. Permission checks mirror the app's can() checks.

create or replace function public.my_workday(p_branch uuid, p_operator boolean)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with me as (
    select app.staff_id() as id, app.staff_role() as role, (now() at time zone 'Asia/Kolkata')::date as today
  )
  select jsonb_build_object(
    'checked_in', p_branch is not null and exists (
      select 1 from public.staff_attendance a, me where a.staff_id = me.id and a.work_date = me.today),
    'templates', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'kind', t.kind, 'label', t.label, 'responsible', t.responsible) order by t.sort)
        from public.checklist_templates t where t.is_active and t.kind in ('opening', 'closing')), '[]'::jsonb),
    'runs', coalesce((
      select jsonb_agg(jsonb_build_object('kind', r.kind, 'signed_off_at', r.signed_off_at,
               'items', coalesce((select jsonb_agg(jsonb_build_object('template_id', i.template_id, 'done', i.done))
                                    from public.checklist_run_items i where i.run_id = r.id), '[]'::jsonb)))
        from public.checklist_runs r, me where r.branch_id = p_branch and r.run_date = me.today), '[]'::jsonb),
    'machines', case when p_operator and p_branch is not null then coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name) order by e.name)
        from public.equipment e, me
       where e.branch_id = p_branch and e.is_active and e.status = 'in_service'
         and not exists (select 1 from public.equipment_daily_checks c where c.equipment_id = e.id and c.check_date = me.today)), '[]'::jsonb)
      else '[]'::jsonb end,
    'hours', (
      select jsonb_build_object('closes_at', h.closes_at, 'is_closed', h.is_closed)
        from public.working_hours h, me
       where h.branch_id = p_branch and h.weekday = extract(dow from me.today)::int),
    'new_tasks', coalesce((
      select jsonb_agg(x order by x->>'created_at' desc) from (
        select jsonb_build_object('id', t.id, 'title', t.title, 'priority', t.priority, 'created_at', t.created_at,
                                  'patient', (select p.full_name from public.patients p where p.id = t.patient_id)) as x
          from public.care_tasks t, me
         where t.status = 'open' and t.created_at >= now() - interval '3 days'
           and (t.assigned_staff_id = me.id or (t.assigned_staff_id is null and t.assigned_role = me.role))
         order by t.created_at desc limit 5) s), '[]'::jsonb),
    'my_open', (
      select count(*) from public.care_tasks t, me
       where t.status in ('open', 'in_progress')
         and (t.assigned_staff_id = me.id or (t.assigned_staff_id is null and t.assigned_role = me.role))),
    'waiting', case when app.has_perm('appointments', 'view') and p_branch is not null then (
      select count(*) from public.appointments a, me
       where a.branch_id = p_branch and a.status = 'checked_in'
         and a.starts_at >= (me.today::timestamp at time zone 'Asia/Kolkata')) else 0 end,
    'approvals', case when app.has_perm('appointments', 'approve') then (
      select count(*) from public.appointments a where a.needs_approval and a.status <> 'cancelled') else 0 end,
    'follow_ups', case when app.has_perm('enquiries', 'view') then (
      select count(*) from public.enquiries e, me
       where e.status in ('new', 'contacted', 'consulted', 'quoted', 'negotiation') and e.next_follow_up <= me.today) else 0 end,
    'new_enquiries', case when app.has_perm('enquiries', 'view') then (
      select count(*) from public.enquiries e where e.status = 'new') else 0 end,
    'unpaid_today', case when app.has_perm('billing', 'view') and p_branch is not null then (
      select count(*) from public.invoices i, me
       where i.branch_id = p_branch and i.status in ('unpaid', 'partial') and i.invoice_date = me.today) else 0 end,
    'leave_pending', case when app.has_perm('hr', 'approve') then (
      select count(*) from public.leave_requests l, me where l.status = 'pending' and l.staff_id <> me.id) else 0 end
  )
  from me;
$$;

revoke all on function public.my_workday(uuid, boolean) from public, anon;
grant execute on function public.my_workday(uuid, boolean) to authenticated;
