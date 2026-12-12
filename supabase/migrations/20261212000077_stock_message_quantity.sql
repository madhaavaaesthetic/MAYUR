-- 12 Dec 2026: the "not enough stock" message lost its number. trim(trailing '0') turned 0 into an empty
-- string ("Only piece of Syringe 2 ml in stock") and would turn a whole 10 into "1". trim_scale() keeps the
-- value and drops only the decimal zeros. Stock logic unchanged.
create or replace function app.stock_take_fefo(p_branch uuid, p_product uuid, p_qty numeric, p_batch uuid, p_movement text, p_ref_table text, p_ref_id uuid, p_staff uuid, p_on date default null::date)
 returns void
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_left numeric := p_qty;
  v_on date := coalesce(p_on, app.branch_date(p_branch, now()));
  b record;
  v_avail numeric;
  v_name text;
  v_unit text;
begin
  if p_qty <= 0 then raise exception 'Quantity must be more than zero' using errcode = '23514'; end if;
  if p_batch is not null then
    if not exists (select 1 from public.product_batches where id = p_batch and branch_id = p_branch and product_id = p_product) then
      raise exception 'That batch isn''t at this branch';
    end if;
    perform app.stock_post(p_batch, p_movement, -p_qty, p_ref_table, p_ref_id, null, p_staff);
    return;
  end if;
  select coalesce(sum(qty_on_hand), 0) into v_avail from public.product_batches
   where branch_id = p_branch and product_id = p_product and qty_on_hand > 0 and (expiry is null or expiry >= v_on);
  if v_avail < p_qty then
    select name, unit into v_name, v_unit from public.products where id = p_product;
    raise exception 'Only % % of % in stock at this branch (expired batches excluded)',
      trim_scale(v_avail)::text, v_unit, v_name using errcode = '23514';
  end if;
  for b in select id, qty_on_hand from public.product_batches
            where branch_id = p_branch and product_id = p_product and qty_on_hand > 0 and (expiry is null or expiry >= v_on)
            order by expiry nulls last, received_at, id for update loop
    exit when v_left <= 0;
    perform app.stock_post(b.id, p_movement, -least(b.qty_on_hand, v_left), p_ref_table, p_ref_id, null, p_staff);
    v_left := v_left - least(b.qty_on_hand, v_left);
  end loop;
end;
$function$;
