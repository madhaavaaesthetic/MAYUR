-- The "New bill" notification is written when the bill is created, usually seconds before it is paid,
-- so "Due: ₹…" went stale. Point to the bill instead; the Bills page shows the live balance.
do $$
declare r record;
begin
  for r in select p.oid from pg_proc p where p.proname = 'invoices_patient_notify' and p.prokind = 'f' loop
    execute replace(
      pg_get_functiondef(r.oid),
      $q$case when new.balance_paise > 0 then 'Due: ₹' || to_char(new.balance_paise / 100.0, 'FM99,99,99,990.00') else 'Paid' end$q$,
      $q$'Tap to see the bill, payments and any balance.'$q$
    );
  end loop;
end $$;
