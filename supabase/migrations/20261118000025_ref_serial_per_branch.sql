-- 025 · Booking reference serial runs continuously per branch (user, 2026-11-18).
-- Format unchanged: MA-<BRANCH>-<DDMMYY>-<serial>, DDMMYY = appointment date (branch timezone).
-- The serial no longer restarts each day: BAM counts 001, 002, 003 … across all dates; TNA and BW keep
-- their own independent counts. Serials grow past 999 (1000, 1001 …) and are never truncated.
-- Existing references are NOT renumbered (they are immutable and may already have been given to
-- patients); each branch continues after the number of appointments it already has.
-- appointment_ref_counters (per-day, from 024) is left in place but no longer used.

create table public.appointment_ref_serials (
  branch_id   uuid primary key references public.branches (id),
  next_value  integer not null default 1
);
alter table public.appointment_ref_serials enable row level security;  -- trigger-only, no policies
revoke all on public.appointment_ref_serials from anon, authenticated;
comment on table public.appointment_ref_counters is 'Unused since migration 025 (per-day serials replaced by per-branch serials).';

insert into public.appointment_ref_serials (branch_id, next_value)
select branch_id, count(*) + 1 from public.appointments group by branch_id;

/** Zero-pad to at least 3 digits without ever cutting longer serials (lpad alone would truncate 1000 → 100). */
create or replace function app.ref_serial(p integer)
returns text language sql immutable set search_path = '' as $$
  select lpad(p::text, greatest(3, length(p::text)), '0')
$$;

create or replace function app.appointments_assign_ref()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_tz text;
  v_seq integer;
begin
  if tg_op = 'INSERT' then
    select b.code, b.timezone into v_code, v_tz from public.branches b where b.id = new.branch_id;
    insert into public.appointment_ref_serials (branch_id) values (new.branch_id) on conflict (branch_id) do nothing;
    update public.appointment_ref_serials set next_value = next_value + 1
     where branch_id = new.branch_id returning next_value - 1 into v_seq;
    new.ref := 'MA-' || v_code || '-' || to_char((new.starts_at at time zone coalesce(v_tz, 'Asia/Kolkata'))::date, 'DDMMYY')
               || '-' || app.ref_serial(v_seq);
  elsif new.ref is distinct from old.ref then
    raise exception 'A booking reference cannot be changed' using errcode = '23514';
  end if;
  return new;
end;
$$;
