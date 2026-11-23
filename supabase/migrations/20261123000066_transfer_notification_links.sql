-- Health check 23 Nov 2026: stock-transfer notifications linked to /inventory/transfers/<id>, which does
-- not exist (the page is /pharmacy/transfers/<id>), so tapping them showed "page not found".
-- Same exact-text patch approach as migration 065; aborts if the text is missing.

do $patch$
declare
  v_fn text;
  def text;
begin
  foreach v_fn in array array['dispatch_stock_transfer', 'request_stock_transfer'] loop
    select pg_get_functiondef(p.oid) into def
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_fn;
    if def is null or position('''/inventory/transfers/''' in def) = 0 then
      raise exception 'patch text not found in %', v_fn;
    end if;
    execute replace(def, '''/inventory/transfers/''', '''/pharmacy/transfers/''');
  end loop;
  update public.staff_notifications set link = replace(link, '/inventory/transfers/', '/pharmacy/transfers/')
   where link like '/inventory/transfers/%';
end
$patch$;
