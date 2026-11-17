-- 024 · Booking references + in-app notifications.
--  1. Every appointment gets a human reference, unique and immutable:
--       MA-<BRANCH>-<DDMMYY>-<serial>   e.g. MA-BAM-201126-003
--     DDMMYY = the appointment's date in the branch's timezone; the serial restarts per branch per day.
--     The website shows the patient this same reference and staff can search it. It never changes,
--     even if the appointment is rescheduled, so it always matches what the patient was given.
--  2. notifications: branch-scoped feed (website bookings first) with per-staff read state,
--     written only by triggers, delivered live through Supabase Realtime.

-- ───────────── 1. Booking references ─────────────

create table public.appointment_ref_counters (
  branch_id   uuid not null references public.branches (id),
  ref_date    date not null,
  next_value  integer not null default 1,
  primary key (branch_id, ref_date)
);
alter table public.appointment_ref_counters enable row level security;  -- trigger-only, no policies
revoke all on public.appointment_ref_counters from anon, authenticated;

alter table public.appointments add column ref text;

-- Number existing appointments per branch and appointment day in creation order, then seed the counters.
with numbered as (
  select a.id, b.code,
         (a.starts_at at time zone b.timezone)::date as d,
         a.branch_id,
         row_number() over (partition by a.branch_id, (a.starts_at at time zone b.timezone)::date order by a.created_at, a.id) as n
  from public.appointments a join public.branches b on b.id = a.branch_id
)
update public.appointments a
   set ref = 'MA-' || numbered.code || '-' || to_char(numbered.d, 'DDMMYY') || '-' || lpad(numbered.n::text, 3, '0')
  from numbered where numbered.id = a.id;

insert into public.appointment_ref_counters (branch_id, ref_date, next_value)
select a.branch_id, (a.starts_at at time zone b.timezone)::date, count(*) + 1
from public.appointments a join public.branches b on b.id = a.branch_id
group by 1, 2;

alter table public.appointments alter column ref set not null;
create unique index appointments_ref_uniq on public.appointments (ref);

/** Assign the reference on insert; refuse changes afterwards. Runs before the main write trigger. */
create or replace function app.appointments_assign_ref()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_tz text;
  v_day date;
  v_seq integer;
begin
  if tg_op = 'INSERT' then
    select b.code, b.timezone into v_code, v_tz from public.branches b where b.id = new.branch_id;
    v_day := (new.starts_at at time zone coalesce(v_tz, 'Asia/Kolkata'))::date;
    insert into public.appointment_ref_counters (branch_id, ref_date) values (new.branch_id, v_day)
      on conflict (branch_id, ref_date) do nothing;
    update public.appointment_ref_counters set next_value = next_value + 1
     where branch_id = new.branch_id and ref_date = v_day returning next_value - 1 into v_seq;
    new.ref := 'MA-' || v_code || '-' || to_char(v_day, 'DDMMYY') || '-' || lpad(v_seq::text, 3, '0');
  elsif new.ref is distinct from old.ref then
    raise exception 'A booking reference cannot be changed' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Trigger names fire alphabetically: "appointments_assign_ref" runs before "appointments_before_write".
create trigger appointments_assign_ref before insert or update on public.appointments
  for each row execute function app.appointments_assign_ref();

-- ───────────── 2. Notifications ─────────────

create table public.notifications (
  id              uuid primary key default app.uuid7(),
  business_id     uuid not null references public.businesses (id),
  branch_id       uuid references public.branches (id),
  kind            text not null check (kind in ('website_booking', 'portal_booking', 'system')),
  title           text not null,
  body            text,
  link            text,
  appointment_id  uuid references public.appointments (id) on delete cascade,
  created_at      timestamptz not null default now()
);
create index notifications_branch_time_idx on public.notifications (branch_id, created_at desc);
create index notifications_business_time_idx on public.notifications (business_id, created_at desc);
create index notifications_appointment_idx on public.notifications (appointment_id);

create table public.notification_reads (
  notification_id  uuid not null references public.notifications (id) on delete cascade,
  staff_id         uuid not null references public.staff_profiles (id) on delete cascade,
  read_at          timestamptz not null default now(),
  primary key (notification_id, staff_id)
);
create index notification_reads_staff_idx on public.notification_reads (staff_id);

/** One notification per booking that came from outside the clinic (website now, patient portal later). */
create or replace function app.notify_external_booking()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_code text;
  v_who text;
begin
  if new.source not in ('website', 'portal') then
    return null;
  end if;
  select b.timezone, b.code into v_tz, v_code from public.branches b where b.id = new.branch_id;
  select p.full_name into v_who from public.patients p where p.id = new.patient_id;
  insert into public.notifications (business_id, branch_id, kind, title, body, link, appointment_id)
  values (
    new.business_id,
    new.branch_id,
    case new.source when 'website' then 'website_booking' else 'portal_booking' end,
    case new.source when 'website' then 'New website booking' else 'New patient-portal booking' end,
    coalesce(v_who, new.guest_name, 'Patient') || ' · ' ||
      to_char(new.starts_at at time zone coalesce(v_tz, 'Asia/Kolkata'), 'Dy DD Mon, HH12:MI AM') ||
      ' · ' || v_code || ' · ' || new.ref,
    '/appointments/' || new.id,
    new.id
  );
  return null;
end;
$$;

create trigger appointments_notify after insert on public.appointments
  for each row execute function app.notify_external_booking();

revoke all on public.notifications, public.notification_reads from anon;
revoke all on public.notifications from authenticated;
grant select on public.notifications to authenticated;
grant select, insert on public.notification_reads to authenticated;

alter table public.notifications enable row level security;
alter table public.notification_reads enable row level security;

create policy notifications_select on public.notifications for select to authenticated
  using (
    business_id = (select app.staff_business_id())
    and (select app.has_perm('appointments', 'view'))
    and (branch_id is null or branch_id in (select app.accessible_branch_ids()))
  );

create policy notification_reads_select on public.notification_reads for select to authenticated
  using (staff_id = (select app.staff_id()));
create policy notification_reads_insert on public.notification_reads for insert to authenticated
  with check (staff_id = (select app.staff_id()));

alter publication supabase_realtime add table public.notifications;
