-- 058 · Click-through fix: a visit can't be checked in before its day (found checking in tomorrow's visit today).
create or replace function app.appointments_checkin_day()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'checked_in' and old.status is distinct from 'checked_in'
     and app.branch_date(new.branch_id, new.starts_at) > app.branch_date(new.branch_id, now()) then
    raise exception 'This visit is on %; check the patient in on that day (or move the visit to today first)',
      to_char(app.branch_date(new.branch_id, new.starts_at), 'DD Mon') using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger appointments_checkin_day before update of status on public.appointments for each row execute function app.appointments_checkin_day();
revoke all on function app.appointments_checkin_day() from public, anon, authenticated;
