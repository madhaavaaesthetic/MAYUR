-- Shifts, lunch batches and leave balance (clinic information form, 1 Dec 2026).
--
-- The clinic's form gives every person a usual shift ("11 am – 7 pm") and a lunch batch (1 or 2), and a
-- leave allowance ("Leave days per year (casual / sick / earned): 12"). Until now MAYUR only knew the branch
-- opening time and recorded the lunch batch per day, and leave had no balance.
--   • staff_profiles.shift_start / shift_end / lunch_batch.
--   • check_in: late is measured against the person's own shift (an approved shift change for that day
--     wins), minus the usual reporting buffer; without a shift it uses the branch opening time as before.
--   • toggle_break: defaults to the person's lunch batch.
--   • Leave balance per leave year: settings hr.leave_days_per_year (12), hr.leave_year_start_month (1 = Jan),
--     hr.leave_prorate_joiners (true: someone joining mid-year gets a share), hr.leave_counted_kinds
--     (casual, sick, earned, emergency). Days are counted without the branch's weekly closed days and holidays.
--     request_leave refuses counted leave beyond what is left (approved + already requested); the rest can be
--     taken as unpaid leave.

alter table public.staff_profiles
  add column if not exists shift_start time,
  add column if not exists shift_end time,
  add column if not exists lunch_batch smallint check (lunch_batch in (1, 2));
alter table public.staff_profiles
  add constraint staff_profiles_shift_check check ((shift_start is null) = (shift_end is null) and (shift_start is null or shift_end > shift_start));

insert into public.settings (business_id, branch_id, key, value)
select b.id, null, x.k, x.v from public.businesses b,
  (values ('hr.leave_days_per_year', '12'::jsonb), ('hr.leave_year_start_month', '1'::jsonb), ('hr.leave_prorate_joiners', 'true'::jsonb),
          ('hr.leave_counted_kinds', '["casual", "sick", "earned", "emergency"]'::jsonb)) as x(k, v)
where not exists (select 1 from public.settings s where s.business_id = b.id and s.branch_id is null and s.key = x.k);

-- ───────────── Leave days and balance ─────────────

-- Working days of a leave: the staff member's home branch closed days and holidays are not counted.
create or replace function app.leave_day_count(p_staff uuid, p_from date, p_to date)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer
  from generate_series(p_from, p_to, interval '1 day') as g(d)
  join public.staff_profiles sp on sp.id = p_staff
  where not exists (select 1 from public.working_hours w where w.branch_id = sp.home_branch_id and w.weekday = extract(dow from g.d) and w.is_closed)
    and not exists (select 1 from public.holidays h where h.branch_id = sp.home_branch_id and h.date = g.d::date)
$$;

-- Balance for the leave year that contains p_on. No permission check: callers below do it.
create or replace function app.leave_balance_for(p_staff uuid, p_on date)
returns table (year_start date, year_end date, entitled numeric, taken integer, pending integer, remaining numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  sp public.staff_profiles;
  v_days numeric;
  v_month integer;
  v_prorate boolean;
  v_kinds text[];
  v_start date;
  v_end date;
  v_ent numeric;
  v_taken integer;
  v_pending integer;
begin
  select * into sp from public.staff_profiles where id = p_staff;
  if sp.id is null then return; end if;
  select coalesce((select (value #>> '{}')::numeric from public.settings where business_id = sp.business_id and branch_id is null and key = 'hr.leave_days_per_year'), 12) into v_days;
  select coalesce((select (value #>> '{}')::integer from public.settings where business_id = sp.business_id and branch_id is null and key = 'hr.leave_year_start_month'), 1) into v_month;
  select coalesce((select (value #>> '{}')::boolean from public.settings where business_id = sp.business_id and branch_id is null and key = 'hr.leave_prorate_joiners'), true) into v_prorate;
  select coalesce((select array(select jsonb_array_elements_text(value)) from public.settings where business_id = sp.business_id and branch_id is null and key = 'hr.leave_counted_kinds'),
                  array['casual', 'sick', 'earned', 'emergency']) into v_kinds;
  v_month := least(greatest(v_month, 1), 12);
  v_start := make_date(extract(year from p_on)::integer - case when extract(month from p_on) < v_month then 1 else 0 end, v_month, 1);
  v_end := (v_start + interval '1 year' - interval '1 day')::date;

  v_ent := v_days;
  if v_prorate and sp.joined_on is not null and sp.joined_on > v_start and sp.joined_on <= v_end then
    -- Months left in the leave year, counting the joining month.
    v_ent := round(v_days * (12 - ((extract(year from sp.joined_on) - extract(year from v_start)) * 12 + extract(month from sp.joined_on) - extract(month from v_start))) / 12);
  end if;

  select coalesce(sum(app.leave_day_count(p_staff, greatest(l.from_date, v_start), least(l.to_date, v_end))) filter (where l.status = 'approved'), 0),
         coalesce(sum(app.leave_day_count(p_staff, greatest(l.from_date, v_start), least(l.to_date, v_end))) filter (where l.status = 'pending'), 0)
    into v_taken, v_pending
  from public.leave_requests l
  where l.staff_id = p_staff and l.kind = any (v_kinds) and l.status in ('approved', 'pending')
    and l.from_date <= v_end and l.to_date >= v_start;

  return query select v_start, v_end, v_ent, v_taken, v_pending, v_ent - v_taken;
end;
$$;
revoke all on function app.leave_day_count(uuid, date, date), app.leave_balance_for(uuid, date) from public, anon, authenticated;

-- Own balance, or (HR / Center Head / super admin) the balance of staff they can see.
create or replace function public.leave_balances(p_on date default null)
returns table (staff_id uuid, year_start date, year_end date, entitled numeric, taken integer, pending integer, remaining numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := app.staff_id();
  v_all boolean := coalesce(app.is_super_admin() or app.has_perm('hr', 'approve') or app.has_perm('hr', 'edit'), false);
begin
  if v_me is null then raise exception 'Not signed in as staff' using errcode = '42501'; end if;
  return query
    select s.id, b.year_start, b.year_end, b.entitled, b.taken, b.pending, b.remaining
    from public.staff_profiles s
    cross join lateral app.leave_balance_for(s.id, coalesce(p_on, current_date)) b
    where s.is_active and (s.id = v_me or (v_all and s.id in (select app.visible_staff_ids())));
end;
$$;
revoke all on function public.leave_balances(date) from public, anon;
grant execute on function public.leave_balances(date) to authenticated;

-- ───────────── request_leave: same rules as before + balance check ─────────────
create or replace function public.request_leave(p_from date, p_to date, p_kind text, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := app.staff_id();
  v_weekend boolean;
  v_emergency boolean := p_kind in ('emergency', 'sick');
  v_id uuid;
  v_kinds text[];
  v_days integer;
  b record;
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

  -- Leave allowance (clinic form: 12 days a year for casual / sick / earned).
  select coalesce((select array(select jsonb_array_elements_text(value)) from public.settings
                    where business_id = app.staff_business_id() and branch_id is null and key = 'hr.leave_counted_kinds'),
                  array['casual', 'sick', 'earned', 'emergency']) into v_kinds;
  if p_kind = any (v_kinds) then
    select * into b from app.leave_balance_for(v_staff, p_from);
    v_days := app.leave_day_count(v_staff, greatest(p_from, b.year_start), least(p_to, b.year_end));
    if v_days > b.remaining - b.pending then
      raise exception 'Only % leave day(s) left for this leave year (% already requested and waiting). Ask for the extra days as Unpaid leave.',
        greatest(b.remaining - b.pending, 0), b.pending using errcode = '23514';
    end if;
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

-- ───────────── check_in: own shift first ─────────────
create or replace function public.check_in(p_branch uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := app.staff_id();
  v_day date := app.branch_date(p_branch, now());
  v_open time;
  v_start time;
  v_change text;
  v_tz text := (select timezone from public.branches where id = p_branch);
  v_expected timestamptz;
  v_late integer := 0;
  v_id uuid;
  v_count integer;
begin
  if v_staff is null or p_branch not in (select app.accessible_branch_ids()) then raise exception 'You don''t work at that branch' using errcode = '42501'; end if;
  if exists (select 1 from public.staff_attendance where staff_id = v_staff and work_date = v_day) then raise exception 'You have already checked in today' using errcode = '23514'; end if;

  -- An approved shift change for today ("12:00–21:00") wins over the usual shift.
  select substring(r.requested_shift from '(\d{1,2}[:.]\d{2})') into v_change
    from public.shift_change_requests r
   where r.staff_id = v_staff and r.work_date = v_day and r.status = 'approved'
   order by r.decided_at desc nulls last limit 1;
  if v_change is not null then
    begin
      v_start := replace(v_change, '.', ':')::time;
    exception when others then
      v_start := null;
    end;
  end if;
  v_start := coalesce(v_start, (select shift_start from public.staff_profiles where id = v_staff));
  if v_start is null then
    select opens_at into v_open from public.working_hours where branch_id = p_branch and weekday = extract(dow from v_day) and not is_closed;
    v_start := v_open;
  end if;

  if v_start is not null then
    v_expected := ((v_day + v_start) - make_interval(mins => app.setting_int('hr.report_minutes_before_opening', 10))) at time zone v_tz;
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

-- ───────────── toggle_break: assigned lunch batch by default ─────────────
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
  update public.staff_attendance
     set on_break_since = now(),
         lunch_batch = coalesce(p_batch, (select lunch_batch from public.staff_profiles where id = a.staff_id), lunch_batch)
   where id = a.id;
  return 'on_break';
end;
$$;

-- ───────────── Clinic form values (Thane) ─────────────
update public.staff_profiles set shift_start = '11:00', shift_end = '19:00', lunch_batch = 1
 where full_name = 'Ritika Rajendra Misal' and shift_start is null;
update public.staff_profiles set shift_start = '11:00', shift_end = '19:00', lunch_batch = 2
 where full_name = 'Tejasvi Mhatre' and shift_start is null;
