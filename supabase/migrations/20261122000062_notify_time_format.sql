-- Patient notifications read "Wed 25 Nov, 4:30 pm" like the rest of the app (was "Wed 25 Nov, 04:30 PM").
do $$
declare r record;
begin
  for r in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where p.proname in ('notify_external_booking', 'appointments_patient_notify') and p.prokind = 'f'
  loop
    execute replace(pg_get_functiondef(r.oid), 'Dy DD Mon, HH12:MI AM', 'Dy FMDD Mon, FMHH12:MI am');
  end loop;
end $$;
