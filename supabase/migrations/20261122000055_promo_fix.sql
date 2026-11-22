-- 055 · app.promo_discount: qualify shop_orders columns (the OUT parameter promo_id shadowed the column).
create or replace function app.promo_discount(p_business uuid, p_patient uuid, p_code text, p_subtotal bigint, out promo_id uuid, out discount bigint)
language plpgsql stable security definer set search_path = '' as $$
declare pr public.promos;
begin
  select * into pr from public.promos x where x.business_id = p_business and x.code = upper(trim(p_code)) and x.is_active;
  if pr.id is null then raise exception 'That code isn''t valid' using errcode = '23514'; end if;
  if (pr.starts_on is not null and current_date < pr.starts_on) or (pr.ends_on is not null and current_date > pr.ends_on) then raise exception 'That code has expired' using errcode = '23514'; end if;
  if p_subtotal < pr.min_order_paise then raise exception 'Add items worth ₹% to use this code', to_char(pr.min_order_paise / 100.0, 'FM99,99,990') using errcode = '23514'; end if;
  if pr.usage_limit is not null and (select count(*) from public.shop_orders o where o.promo_id = pr.id and o.status <> 'cancelled') >= pr.usage_limit then
    raise exception 'That code has been fully used' using errcode = '23514';
  end if;
  if (select count(*) from public.shop_orders o where o.promo_id = pr.id and o.patient_id = p_patient and o.status <> 'cancelled') >= pr.per_patient_limit then
    raise exception 'You have already used this code' using errcode = '23514';
  end if;
  promo_id := pr.id;
  discount := case when pr.kind = 'percent' then round(p_subtotal * pr.value / 100) else round(pr.value * 100) end;
  if pr.max_discount_paise is not null then discount := least(discount, pr.max_discount_paise); end if;
  discount := least(discount, p_subtotal);
end;
$$;
