-- 054 · M7 shop (PRD §6.15): catalogue, favourites, cart, promos, orders for pickup at a branch, back-in-stock alerts.

-- ───────────── Shop ─────────────
create table public.shop_items (
  product_id   uuid primary key references public.products (id),
  business_id  uuid not null references public.businesses (id),
  visible      boolean not null default true,
  title        text,
  description  text,
  category     text,
  image_path   text,
  sort         integer not null default 0,
  updated_at   timestamptz not null default now()
);
create index shop_items_business_idx on public.shop_items (business_id, visible, sort);
create trigger shop_items_updated_at before update on public.shop_items for each row execute function app.set_updated_at();

create table public.promos (
  id                  uuid primary key default app.uuid7(),
  business_id         uuid not null references public.businesses (id),
  code                text not null check (code ~ '^[A-Z0-9_-]{3,20}$'),
  description         text,
  kind                text not null check (kind in ('percent', 'amount')),
  value               numeric(12, 2) not null check (value > 0),
  min_order_paise     bigint not null default 0,
  max_discount_paise  bigint,
  starts_on           date,
  ends_on             date,
  usage_limit         integer,
  per_patient_limit   integer not null default 1,
  is_active           boolean not null default true,
  created_by          uuid references public.staff_profiles (id),
  created_at          timestamptz not null default now(),
  unique (business_id, code),
  check (kind <> 'percent' or value <= 100)
);
create index promos_created_by_idx on public.promos (created_by);
create trigger audit after insert or update or delete on public.promos for each row execute function app.audit_row();

-- One row per patient: cart [{product_id, qty}] (cleared by setting it to '[]') and favourite products.
create table public.shop_carts (
  patient_id  uuid primary key references public.patients (id),
  items       jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 30),
  favorites   uuid[] not null default '{}' check (cardinality(favorites) <= 200),
  updated_at  timestamptz not null default now()
);

create table public.shop_notify_requests (
  patient_id  uuid not null references public.patients (id),
  product_id  uuid not null references public.products (id),
  branch_id   uuid not null references public.branches (id),
  created_at  timestamptz not null default now(),
  notified_at timestamptz,
  primary key (patient_id, product_id, branch_id)
);
create index shop_notify_product_idx on public.shop_notify_requests (product_id, branch_id);
create index shop_notify_branch_idx on public.shop_notify_requests (branch_id);

create table public.shop_order_series (branch_id uuid not null references public.branches (id), fy text not null, next_no integer not null default 1, primary key (branch_id, fy));
alter table public.shop_order_series enable row level security;
revoke all on public.shop_order_series from anon, authenticated;

create table public.shop_orders (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  branch_id        uuid not null references public.branches (id),
  patient_id       uuid not null references public.patients (id),
  number           text not null unique,
  status           text not null default 'placed' check (status in ('placed', 'paid', 'ready', 'collected', 'cancelled')),
  pay_mode         text not null check (pay_mode in ('online', 'at_pickup')),
  subtotal_paise   bigint not null,
  discount_paise   bigint not null default 0,
  total_paise      bigint not null,
  promo_id         uuid references public.promos (id),
  notes            text,
  invoice_id       uuid references public.invoices (id),
  cancel_reason    text,
  placed_by_user   uuid references auth.users (id),
  handled_by       uuid references public.staff_profiles (id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  paid_at          timestamptz,
  ready_at         timestamptz,
  collected_at     timestamptz,
  check (status <> 'cancelled' or cancel_reason is not null)
);
create index shop_orders_branch_idx on public.shop_orders (branch_id, status, created_at desc);
create index shop_orders_business_idx on public.shop_orders (business_id);
create index shop_orders_patient_idx on public.shop_orders (patient_id, created_at desc);
create index shop_orders_promo_idx on public.shop_orders (promo_id);
create index shop_orders_invoice_idx on public.shop_orders (invoice_id);
create index shop_orders_user_idx on public.shop_orders (placed_by_user);
create index shop_orders_handled_idx on public.shop_orders (handled_by);
create trigger shop_orders_updated_at before update on public.shop_orders for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.shop_orders for each row execute function app.audit_row();
alter table public.payment_links add constraint payment_links_shop_order_fk foreign key (shop_order_id) references public.shop_orders (id);

create table public.shop_order_items (
  id            uuid primary key default app.uuid7(),
  order_id      uuid not null references public.shop_orders (id),
  product_id    uuid not null references public.products (id),
  name          text not null,
  qty           integer not null check (qty > 0),
  rate_paise    bigint not null,
  gst_pct       numeric(5, 2) not null,
  total_paise   bigint not null
);
create index shop_order_items_order_idx on public.shop_order_items (order_id);
create index shop_order_items_product_idx on public.shop_order_items (product_id);

/** Discount for a promo code on a subtotal for the active patient; raises a readable message if not usable. */
create or replace function app.promo_discount(p_business uuid, p_patient uuid, p_code text, p_subtotal bigint, out promo_id uuid, out discount bigint)
language plpgsql stable security definer set search_path = '' as $$
declare pr public.promos;
begin
  select * into pr from public.promos where business_id = p_business and code = upper(trim(p_code)) and is_active;
  if pr.id is null then raise exception 'That code isn''t valid' using errcode = '23514'; end if;
  if (pr.starts_on is not null and current_date < pr.starts_on) or (pr.ends_on is not null and current_date > pr.ends_on) then raise exception 'That code has expired' using errcode = '23514'; end if;
  if p_subtotal < pr.min_order_paise then raise exception 'Add items worth ₹% to use this code', to_char(pr.min_order_paise / 100.0, 'FM99,99,990') using errcode = '23514'; end if;
  if pr.usage_limit is not null and (select count(*) from public.shop_orders where promo_id = pr.id and status <> 'cancelled') >= pr.usage_limit then raise exception 'That code has been fully used' using errcode = '23514'; end if;
  if (select count(*) from public.shop_orders where promo_id = pr.id and patient_id = p_patient and status <> 'cancelled') >= pr.per_patient_limit then raise exception 'You have already used this code' using errcode = '23514'; end if;
  promo_id := pr.id;
  discount := case when pr.kind = 'percent' then round(p_subtotal * pr.value / 100) else round(pr.value * 100) end;
  if pr.max_discount_paise is not null then discount := least(discount, pr.max_discount_paise); end if;
  discount := least(discount, p_subtotal);
end;
$$;

create or replace function public.portal_check_promo(p_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_patient uuid := app.patient_id();
  v_business uuid;
  v_sub bigint;
  r record;
begin
  if v_patient is null then raise exception 'Please sign in again' using errcode = '42501'; end if;
  select business_id into v_business from public.patients where id = v_patient;
  select coalesce(sum(c.qty * p.selling_price_paise), 0) into v_sub
  from public.shop_carts sc cross join jsonb_to_recordset(sc.items) c(product_id uuid, qty integer) join public.products p on p.id = c.product_id where sc.patient_id = v_patient;
  select * into r from app.promo_discount(v_business, v_patient, p_code, v_sub);
  return jsonb_build_object('code', upper(trim(p_code)), 'discount_paise', r.discount, 'subtotal_paise', v_sub);
end;
$$;

/** Cart → order at a pickup branch. Prices from the catalogue, stock checked at that branch. Online orders wait for payment. */
create or replace function public.portal_place_order(p_branch uuid, p_promo text, p_pay_mode text, p_notes text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_patient uuid := app.patient_id();
  pt public.patients;
  v_sub bigint := 0;
  v_disc bigint := 0;
  v_promo uuid;
  v_id uuid;
  v_fy text;
  v_no integer;
  r record;
  pr record;
  v_items jsonb;
begin
  select * into pt from public.patients where id = v_patient;
  if pt.id is null then raise exception 'Please sign in again' using errcode = '42501'; end if;
  if coalesce((select value from public.settings where business_id = pt.business_id and branch_id is null and key = 'shop.enabled')::text, 'true') = 'false' then
    raise exception 'The shop is closed right now' using errcode = '23514';
  end if;
  if not exists (select 1 from public.branches where id = p_branch and business_id = pt.business_id and is_active) then raise exception 'Choose a pickup branch' using errcode = '23514'; end if;
  if p_pay_mode not in ('online', 'at_pickup') then raise exception 'Choose how to pay' using errcode = '23514'; end if;
  if (select count(*) from public.shop_orders where patient_id = v_patient and status = 'placed' and pay_mode = 'at_pickup') >= 3 then
    raise exception 'Please collect your open orders before placing more' using errcode = '23514';
  end if;
  select items into v_items from public.shop_carts where patient_id = v_patient for update;
  if v_items is null or jsonb_array_length(v_items) = 0 then raise exception 'Your cart is empty' using errcode = '23514'; end if;
  for r in
    select c.qty, p.id, p.name, p.strength, p.selling_price_paise, p.gst_pct, p.is_active, s.visible,
      coalesce((select l.on_hand - coalesce(l.expired_qty, 0) from public.stock_levels l where l.branch_id = p_branch and l.product_id = p.id), 0) as avail
    from jsonb_to_recordset(v_items) c(product_id uuid, qty integer) join public.products p on p.id = c.product_id left join public.shop_items s on s.product_id = p.id
  loop
    if r.qty is null or r.qty < 1 or r.qty > 20 then raise exception 'Check the quantity of %', r.name using errcode = '23514'; end if;
    if not r.is_active or not coalesce(r.visible, false) then raise exception '% is no longer sold online; remove it from your cart', r.name using errcode = '23514'; end if;
    if r.avail < r.qty then raise exception 'Only % of % in stock at that branch', greatest(r.avail, 0)::int, r.name using errcode = '23514'; end if;
    v_sub := v_sub + r.qty * r.selling_price_paise;
  end loop;
  if nullif(trim(coalesce(p_promo, '')), '') is not null then
    select * into pr from app.promo_discount(pt.business_id, v_patient, p_promo, v_sub);
    v_promo := pr.promo_id;
    v_disc := pr.discount;
  end if;

  v_fy := app.fy_label(app.branch_date(p_branch, now()));
  insert into public.shop_order_series (branch_id, fy) values (p_branch, v_fy) on conflict do nothing;
  update public.shop_order_series set next_no = next_no + 1 where branch_id = p_branch and fy = v_fy returning next_no - 1 into v_no;
  insert into public.shop_orders (business_id, branch_id, patient_id, number, pay_mode, subtotal_paise, discount_paise, total_paise, promo_id, notes, placed_by_user)
  values (pt.business_id, p_branch, v_patient, (select code from public.branches where id = p_branch) || '/SO/' || v_fy || '/' || lpad(v_no::text, 4, '0'),
    p_pay_mode, v_sub, v_disc, v_sub - v_disc, v_promo, nullif(left(trim(coalesce(p_notes, '')), 500), ''), auth.uid())
  returning id into v_id;
  insert into public.shop_order_items (order_id, product_id, name, qty, rate_paise, gst_pct, total_paise)
  select v_id, p.id, concat_ws(' ', p.name, p.strength), c.qty, p.selling_price_paise, p.gst_pct, c.qty * p.selling_price_paise
  from jsonb_to_recordset(v_items) c(product_id uuid, qty integer) join public.products p on p.id = c.product_id;
  update public.shop_carts set items = '[]'::jsonb, updated_at = now() where patient_id = v_patient;
  if p_pay_mode = 'at_pickup' then
    perform app.notify_staff(app.staff_in_role(p_branch, 'pharmacist') || app.staff_in_role(p_branch, 'front_desk'), 'system', 'Shop order (pay at pickup): ' || pt.full_name,
      'Pack and mark ready', '/pharmacy?tab=orders');
  end if;
  return v_id;
end;
$$;

create or replace function public.portal_cancel_order(p_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.shop_orders;
begin
  select * into o from public.shop_orders where id = p_order for update;
  if o.id is null or o.patient_id is distinct from app.patient_id() then raise exception 'Order not found' using errcode = '42501'; end if;
  if o.status <> 'placed' then raise exception 'This order is already being prepared; please call the clinic' using errcode = '23514'; end if;
  update public.shop_orders set status = 'cancelled', cancel_reason = 'Cancelled by the patient' where id = o.id;
  update public.payment_links set status = 'cancelled' where shop_order_id = o.id and status = 'created';
end;
$$;

/** Staff: prepare / hand over / cancel an order. Collection is recorded when the order is billed (invoice links it). */
create or replace function public.set_shop_order_status(p_order uuid, p_status text, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.shop_orders;
begin
  select * into o from public.shop_orders where id = p_order for update;
  if o.id is null or o.branch_id not in (select app.accessible_branch_ids()) or not app.has_perm('pharmacy', 'view') then raise exception 'Order not found' using errcode = '42501'; end if;
  if p_status = 'ready' and o.status in ('placed', 'paid') then
    if o.status = 'placed' and o.pay_mode = 'online' then raise exception 'This order is waiting for online payment' using errcode = '23514'; end if;
    update public.shop_orders set status = 'ready', ready_at = now(), handled_by = app.staff_id() where id = o.id;
    perform app.notify_patient(o.patient_id, 'Your order ' || o.number || ' is ready', 'Collect it at ' || (select name from public.branches where id = o.branch_id) || '.', '/p/shop/orders');
  elsif p_status = 'cancelled' and o.status in ('placed', 'paid', 'ready') then
    if length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Give a reason' using errcode = '23514'; end if;
    update public.shop_orders set status = 'cancelled', cancel_reason = trim(p_reason), handled_by = app.staff_id() where id = o.id;
    update public.payment_links set status = 'cancelled' where shop_order_id = o.id and status = 'created';
    perform app.notify_patient(o.patient_id, 'Order ' || o.number || ' cancelled', trim(p_reason) || case when o.paid_at is not null then ' Your payment is in your clinic wallet.' else '' end, '/p/shop/orders');
  else
    raise exception 'Can''t change this order from % to %', o.status, p_status using errcode = '23514';
  end if;
end;
$$;

-- The order is collected when its invoice is raised (billing ?order=).
create or replace function public.link_shop_order_invoice(p_order uuid, p_invoice uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare o public.shop_orders;
begin
  select * into o from public.shop_orders where id = p_order for update;
  if o.id is null or o.branch_id not in (select app.accessible_branch_ids()) or not app.has_perm('billing', 'create') then raise exception 'Order not found' using errcode = '42501'; end if;
  if o.status not in ('placed', 'paid', 'ready') then raise exception 'This order is %', o.status using errcode = '23514'; end if;
  if not exists (select 1 from public.invoices where id = p_invoice and patient_id = o.patient_id and branch_id = o.branch_id) then raise exception 'Invoice doesn''t match the order' using errcode = '23514'; end if;
  update public.shop_orders set status = 'collected', collected_at = now(), invoice_id = p_invoice, handled_by = app.staff_id() where id = o.id;
end;
$$;

-- Online payment confirmed (webhook) → booking confirmed / order paid. The money is in the patient's wallet.
create or replace function app.payment_links_paid()
returns trigger language plpgsql security definer set search_path = '' as $$
declare o public.shop_orders;
begin
  if new.status = 'paid' and old.status <> 'paid' then
    if new.shop_order_id is not null then
      select * into o from public.shop_orders where id = new.shop_order_id;
      if o.status = 'placed' then
        update public.shop_orders set status = 'paid', paid_at = now() where id = o.id;
        perform app.notify_staff(app.staff_in_role(o.branch_id, 'pharmacist') || app.staff_in_role(o.branch_id, 'front_desk'), 'system', 'Shop order paid online: ' || o.number, 'Pack and mark ready', '/pharmacy?tab=orders');
        perform app.notify_patient(o.patient_id, 'Payment received for order ' || o.number, 'We will tell you when it is ready to collect.', '/p/shop/orders');
      end if;
    end if;
    if new.appointment_id is not null then
      update public.appointments set status = 'confirmed' where id = new.appointment_id and status = 'scheduled';
      perform app.notify_patient(new.patient_id, 'Advance received · ₹' || to_char(new.amount_paise / 100.0, 'FM99,99,990'), 'It is kept in your clinic wallet and used on your bill.', '/p/bills');
    end if;
  end if;
  return null;
end;
$$;
create trigger payment_links_paid after update of status on public.payment_links for each row execute function app.payment_links_paid();

-- Back in stock → tell the patients who asked (fires on stock receipts / transfers in).
create or replace function app.shop_back_in_stock()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.qty > 0 and new.movement in ('purchase', 'transfer_in', 'opening', 'adjustment') then
    for r in select n.patient_id, p.name from public.shop_notify_requests n join public.products p on p.id = n.product_id
             where n.product_id = new.product_id and n.branch_id = new.branch_id and n.notified_at is null loop
      perform app.notify_patient(r.patient_id, r.name || ' is back in stock', 'Order it from the shop.', '/p/shop/' || new.product_id);
    end loop;
    update public.shop_notify_requests set notified_at = now() where product_id = new.product_id and branch_id = new.branch_id and notified_at is null;
  end if;
  return null;
end;
$$;
create trigger stock_ledger_back_in_stock after insert on public.stock_ledger for each row execute function app.shop_back_in_stock();

-- ───────────── Shop RLS ─────────────
alter table public.shop_items enable row level security;
alter table public.promos enable row level security;
alter table public.shop_carts enable row level security;
alter table public.shop_notify_requests enable row level security;
alter table public.shop_orders enable row level security;
alter table public.shop_order_items enable row level security;
revoke all on public.shop_items, public.promos, public.shop_carts, public.shop_notify_requests, public.shop_orders, public.shop_order_items from anon;
revoke all on public.shop_orders, public.shop_order_items from authenticated;
grant select on public.shop_orders, public.shop_order_items to authenticated;
revoke delete, truncate on public.promos from authenticated;
grant select, insert, update on public.shop_items, public.shop_notify_requests to authenticated;
grant select, insert, update on public.shop_carts to authenticated;
grant select, insert, update on public.promos to authenticated;

create policy shop_items_select on public.shop_items for select to authenticated
  using (business_id = coalesce((select app.staff_business_id()), (select business_id from public.patients where id = (select app.patient_id()))) and (visible or (select app.has_perm('pharmacy', 'view'))));
create policy shop_items_insert on public.shop_items for insert to authenticated
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('pharmacy', 'edit')));
create policy shop_items_update on public.shop_items for update to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('pharmacy', 'edit')))
  with check (business_id = (select app.staff_business_id()));
create policy promos_staff on public.promos for select to authenticated using (business_id = (select app.staff_business_id()) and (select app.has_perm('pharmacy', 'view')));
create policy promos_insert on public.promos for insert to authenticated with check (business_id = (select app.staff_business_id()) and (select app.has_perm('pharmacy', 'edit')));
create policy promos_update on public.promos for update to authenticated using (business_id = (select app.staff_business_id()) and (select app.has_perm('pharmacy', 'edit'))) with check (business_id = (select app.staff_business_id()));
create policy shop_cart_select on public.shop_carts for select to authenticated using (patient_id = (select app.patient_id()));
create policy shop_cart_insert on public.shop_carts for insert to authenticated with check (patient_id = (select app.patient_id()));
create policy shop_cart_update on public.shop_carts for update to authenticated using (patient_id = (select app.patient_id())) with check (patient_id = (select app.patient_id()));
create policy shop_notify_select on public.shop_notify_requests for select to authenticated using (patient_id = (select app.patient_id()));
create policy shop_notify_insert on public.shop_notify_requests for insert to authenticated with check (patient_id = (select app.patient_id()));
create policy shop_orders_select on public.shop_orders for select to authenticated
  using (patient_id = (select app.patient_id()) or (branch_id in (select app.accessible_branch_ids()) and ((select app.has_perm('pharmacy', 'view')) or (select app.has_perm('billing', 'view')))));
create policy shop_order_items_select on public.shop_order_items for select to authenticated using (exists (select 1 from public.shop_orders o where o.id = order_id));

-- Product images for the shop (public read; pharmacy staff upload).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-images', 'shop-images', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
create policy shop_images_write on storage.objects for insert to authenticated
  with check (bucket_id = 'shop-images' and (storage.foldername(name))[1] = (select app.staff_business_id())::text and (select app.has_perm('pharmacy', 'edit')));
create policy shop_images_update on storage.objects for update to authenticated
  using (bucket_id = 'shop-images' and (storage.foldername(name))[1] = (select app.staff_business_id())::text and (select app.has_perm('pharmacy', 'edit')));

revoke all on function public.portal_check_promo(text), public.portal_place_order(uuid, text, text, text), public.portal_cancel_order(uuid), public.set_shop_order_status(uuid, text, text),
  public.link_shop_order_invoice(uuid, uuid) from public, anon;
grant execute on function public.portal_check_promo(text), public.portal_place_order(uuid, text, text, text), public.portal_cancel_order(uuid), public.set_shop_order_status(uuid, text, text),
  public.link_shop_order_invoice(uuid, uuid) to authenticated;
revoke all on function app.promo_discount(uuid, uuid, text, bigint), app.payment_links_paid(), app.shop_back_in_stock() from public, anon;
