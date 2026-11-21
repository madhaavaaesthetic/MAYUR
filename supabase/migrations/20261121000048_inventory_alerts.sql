-- 048 · Inventory screens support: SOP 7.1 categories, product storage instructions, daily low-stock /
-- expiry alert to the inventory in-charge and Center Head (SOP 7.3 "follow approved minimum stock levels",
-- "segregate expired stock").

alter table public.products add column storage_note text;

insert into public.product_categories (business_id, name, sort)
select b.id, x.name, x.sort from public.businesses b,
  (values ('Medicines & clinical supplies', 1), ('Treatment consumables', 2), ('Skin & hair products', 3),
          ('Disposable items', 4), ('PPE & hygiene supplies', 5), ('Stationery & administrative', 6)) as x(name, sort)
on conflict (business_id, name) do nothing;

/** Per branch: products below minimum, expiring within 30 days, and expired stock still on the shelf. */
create or replace view public.stock_alerts with (security_invoker = true) as
select l.business_id, l.branch_id, l.product_id, p.name, p.unit,
       l.on_hand, coalesce(s.reorder_level, p.default_reorder_level) as reorder_level,
       coalesce(l.expired_qty, 0) as expired_qty, coalesce(l.expiring_qty, 0) as expiring_qty, l.next_expiry,
       (coalesce(s.reorder_level, p.default_reorder_level) > 0 and l.on_hand - coalesce(l.expired_qty, 0) < coalesce(s.reorder_level, p.default_reorder_level)) as low,
       (select min(b.expiry) from public.product_batches b where b.branch_id = l.branch_id and b.product_id = l.product_id and b.qty_on_hand > 0
         and b.expiry >= current_date and b.expiry < current_date + 30) as expires_30d
  from public.stock_levels l
  join public.products p on p.id = l.product_id and p.is_active
  left join public.product_branch_settings s on s.product_id = l.product_id and s.branch_id = l.branch_id;
grant select on public.stock_alerts to authenticated;
revoke all on public.stock_alerts from anon;

create or replace function app.stock_alert_digest()
returns void language plpgsql security definer set search_path = '' as $$
declare
  b record;
  v_low int;
  v_exp int;
  v_dead int;
begin
  for b in select id, code from public.branches where is_active loop
    select count(*) filter (where low), count(*) filter (where expires_30d is not null), count(*) filter (where expired_qty > 0)
      into v_low, v_exp, v_dead from public.stock_alerts where branch_id = b.id;
    if v_low + v_exp + v_dead > 0 then
      perform app.notify_staff(app.staff_in_role(b.id, 'pharmacist') || app.staff_in_role(b.id, 'branch_manager'), 'stock',
        'Stock alert · ' || b.code,
        concat_ws(' · ', case when v_low > 0 then v_low || ' below minimum' end, case when v_exp > 0 then v_exp || ' expiring in 30 days' end,
                  case when v_dead > 0 then v_dead || ' with expired stock to write off' end),
        '/pharmacy?tab=alerts');
    end if;
  end loop;
end;
$$;
revoke all on function app.stock_alert_digest() from public, anon, authenticated;

-- 09:00 IST every day.
select cron.schedule('mayur-stock-alerts', '30 3 * * *', $$select app.stock_alert_digest();$$);
