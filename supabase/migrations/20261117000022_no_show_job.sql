-- 022 · Automatic no-shows. Every 15 minutes, appointments still "scheduled"/"confirmed" whose end time
-- passed more than booking.no_show_grace_minutes ago (default 120) become "no_show".
-- Runs inside Postgres via pg_cron, so it works regardless of app traffic. History shows "system".

create extension if not exists pg_cron;

insert into public.settings (business_id, branch_id, key, value)
select b.id, null, 'booking.no_show_grace_minutes', '120'::jsonb from public.businesses b
on conflict (business_id, branch_id, key) do nothing;

create or replace function app.mark_no_shows()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.appointments a
     set status = 'no_show'
   where a.status in ('scheduled', 'confirmed')
     and a.ends_at < now() - make_interval(mins => coalesce((
           select (s.value #>> '{}')::int from public.settings s
            where s.business_id = a.business_id and s.branch_id is null and s.key = 'booking.no_show_grace_minutes'
         ), 120));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function app.mark_no_shows() from public, anon, authenticated;

select cron.schedule('mayur-mark-no-shows', '*/15 * * * *', $$select app.mark_no_shows();$$);
