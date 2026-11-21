-- 040 · Inventory & pharmacy core (plan §4 "011", PRD §6.9).
-- Stock lives in product_batches.qty_on_hand and changes ONLY through the append-only stock_ledger
-- (trigger keeps the batch in step; qty_on_hand >= 0 blocks overselling). Products that aren't
-- batch-tracked use one batch per branch with batch_no '-'. Every write goes through a SECURITY DEFINER
-- function with a 'pharmacy' permission gate and branch access check; staff can only read stock.

-- ───────────── Masters ─────────────
create table public.product_categories (
  id           uuid primary key default app.uuid7(),
  business_id  uuid not null references public.businesses (id),
  name         text not null check (length(trim(name)) > 0),
  sort         integer not null default 0,
  unique (business_id, name)
);

create table public.vendors (
  id              uuid primary key default app.uuid7(),
  business_id     uuid not null references public.businesses (id),
  name            text not null check (length(trim(name)) > 0),
  gstin           text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  contact_person  text,
  phone           text,
  email           text,
  address         text,
  notes           text,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index vendors_business_idx on public.vendors (business_id);
create trigger vendors_updated_at before update on public.vendors for each row execute function app.set_updated_at();

create table public.products (
  id                     uuid primary key default app.uuid7(),
  business_id            uuid not null references public.businesses (id),
  name                   text not null check (length(trim(name)) > 0),
  generic_name           text,             -- salt / composition, used to match prescription lines
  strength               text,
  sku                    text,
  barcode                text,
  category_id            uuid references public.product_categories (id),
  kind                   text not null default 'otc' check (kind in ('rx', 'otc', 'consumable')),
  purpose                text not null default 'resale' check (purpose in ('resale', 'internal', 'both')),
  unit                   text not null default 'unit',   -- what one unit of stock is: tube, vial, strip, ml…
  pack_size              numeric(10, 3) not null default 1 check (pack_size > 0),  -- units per purchase pack
  hsn                    text check (hsn is null or hsn ~ '^[0-9]{4,8}$'),
  gst_pct                numeric(5, 2) not null default 12 check (gst_pct between 0 and 40),
  mrp_paise              bigint check (mrp_paise is null or mrp_paise >= 0),
  selling_price_paise    bigint not null default 0 check (selling_price_paise >= 0),  -- GST-inclusive, per unit
  cost_paise             bigint not null default 0 check (cost_paise >= 0),           -- last purchase cost, per unit
  batch_tracked          boolean not null default true,
  default_reorder_level  numeric(12, 3) not null default 0 check (default_reorder_level >= 0),
  is_active              boolean not null default true,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now()
);
create index products_business_idx on public.products (business_id, is_active);
create index products_category_idx on public.products (category_id);
create unique index products_sku_unique on public.products (business_id, lower(sku)) where sku is not null;
create unique index products_barcode_unique on public.products (business_id, barcode) where barcode is not null;
create index products_name_trgm on public.products using gin (name extensions.gin_trgm_ops);
create trigger products_updated_at before update on public.products for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.products for each row execute function app.audit_row();

create table public.product_branch_settings (
  product_id     uuid not null references public.products (id),
  branch_id      uuid not null references public.branches (id),
  reorder_level  numeric(12, 3) not null default 0 check (reorder_level >= 0),
  rack           text,
  primary key (product_id, branch_id)
);
create index product_branch_settings_branch_idx on public.product_branch_settings (branch_id);

create table public.product_batches (
  id            uuid primary key default app.uuid7(),
  business_id   uuid not null references public.businesses (id),
  branch_id     uuid not null references public.branches (id),
  product_id    uuid not null references public.products (id),
  batch_no      text not null default '-' check (length(trim(batch_no)) > 0),
  expiry        date,
  cost_paise    bigint not null default 0 check (cost_paise >= 0),
  mrp_paise     bigint,
  qty_on_hand   numeric(12, 3) not null default 0 check (qty_on_hand >= 0),
  received_at   timestamptz not null default now()
);
create unique index product_batches_unique on public.product_batches (branch_id, product_id, batch_no, coalesce(expiry, 'infinity'::date));
create index product_batches_product_idx on public.product_batches (product_id, branch_id, expiry);
create index product_batches_business_idx on public.product_batches (business_id);
create index product_batches_branch_idx on public.product_batches (branch_id);

create table public.stock_ledger (
  id               uuid primary key default app.uuid7(),
  business_id      uuid not null references public.businesses (id),
  branch_id        uuid not null references public.branches (id),
  product_id       uuid not null references public.products (id),
  batch_id         uuid not null references public.product_batches (id),
  movement         text not null check (movement in ('opening', 'purchase', 'sale', 'sale_return', 'consumption', 'internal_issue',
                                                     'transfer_out', 'transfer_in', 'writeoff', 'adjustment')),
  qty              numeric(12, 3) not null check (qty <> 0),
  unit_cost_paise  bigint,
  ref_table        text,
  ref_id           uuid,
  note             text,
  created_by       uuid references public.staff_profiles (id),
  created_at       timestamptz not null default now()
);
create index stock_ledger_batch_idx on public.stock_ledger (batch_id);
create index stock_ledger_product_idx on public.stock_ledger (product_id, branch_id, created_at desc);
create index stock_ledger_branch_idx on public.stock_ledger (branch_id, created_at desc);
create index stock_ledger_business_idx on public.stock_ledger (business_id);
create index stock_ledger_ref_idx on public.stock_ledger (ref_table, ref_id);
create index stock_ledger_by_idx on public.stock_ledger (created_by);

create or replace function app.stock_ledger_apply()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'INSERT' then raise exception 'The stock ledger is append-only' using errcode = '42501'; end if;
  update public.product_batches set qty_on_hand = qty_on_hand + new.qty where id = new.batch_id;
  return new;
end;
$$;
create trigger stock_ledger_apply after insert on public.stock_ledger for each row execute function app.stock_ledger_apply();
create trigger stock_ledger_append_only before update or delete on public.stock_ledger for each row execute function app.stock_ledger_apply();

-- Document numbers: BAM/PO/26-27/0001 (po, grn, tr = transfer, adj, use = consumption/issue)
create table public.inventory_series (
  branch_id  uuid not null references public.branches (id),
  kind       text not null check (kind in ('po', 'grn', 'tr', 'adj', 'use')),
  fy         text not null,
  next_no    integer not null default 1,
  primary key (branch_id, kind, fy)
);
create or replace function app.next_stock_number(p_branch uuid, p_kind text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_fy text := app.fy_label(app.branch_date(p_branch, now()));
  v_no integer;
begin
  insert into public.inventory_series (branch_id, kind, fy) values (p_branch, p_kind, v_fy) on conflict do nothing;
  update public.inventory_series set next_no = next_no + 1 where branch_id = p_branch and kind = p_kind and fy = v_fy returning next_no - 1 into v_no;
  return (select code from public.branches where id = p_branch) || '/' || upper(p_kind) || '/' || v_fy || '/' || lpad(v_no::text, 4, '0');
end;
$$;

-- ───────────── Documents ─────────────
create table public.purchase_orders (
  id             uuid primary key default app.uuid7(),
  business_id    uuid not null references public.businesses (id),
  branch_id      uuid not null references public.branches (id),
  vendor_id      uuid not null references public.vendors (id),
  number         text not null unique,
  status         text not null default 'draft' check (status in ('draft', 'sent', 'partial', 'closed', 'cancelled')),
  order_date     date not null,
  expected_date  date,
  notes          text,
  total_paise    bigint not null default 0,
  revision       integer not null default 1,
  created_by     uuid references public.staff_profiles (id),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index purchase_orders_branch_idx on public.purchase_orders (branch_id, order_date desc);
create index purchase_orders_vendor_idx on public.purchase_orders (vendor_id);
create index purchase_orders_business_idx on public.purchase_orders (business_id);
create index purchase_orders_by_idx on public.purchase_orders (created_by);
create trigger purchase_orders_updated_at before update on public.purchase_orders for each row execute function app.set_updated_at();
create trigger audit after insert or update or delete on public.purchase_orders for each row execute function app.audit_row();

-- PO lines are versioned by `revision`: saving a draft writes a new revision; only the latest counts.
create table public.po_items (
  id            uuid primary key default app.uuid7(),
  po_id         uuid not null references public.purchase_orders (id),
  revision      integer not null default 1,
  sort          integer not null,
  product_id    uuid not null references public.products (id),
  qty           numeric(12, 3) not null check (qty > 0),
  received_qty  numeric(12, 3) not null default 0 check (received_qty >= 0),
  rate_paise    bigint not null default 0 check (rate_paise >= 0),   -- pre-GST cost per unit
  gst_pct       numeric(5, 2) not null default 0,
  unique (po_id, revision, sort)
);
create index po_items_product_idx on public.po_items (product_id);

create table public.grns (
  id                   uuid primary key default app.uuid7(),
  business_id          uuid not null references public.businesses (id),
  branch_id            uuid not null references public.branches (id),
  vendor_id            uuid references public.vendors (id),
  po_id                uuid references public.purchase_orders (id),
  number               text not null unique,
  vendor_invoice_no    text,
  vendor_invoice_date  date,
  notes                text,
  total_paise          bigint not null default 0,
  created_by           uuid references public.staff_profiles (id),
  created_at           timestamptz not null default now()
);
create index grns_branch_idx on public.grns (branch_id, created_at desc);
create index grns_vendor_idx on public.grns (vendor_id);
create index grns_po_idx on public.grns (po_id);
create index grns_business_idx on public.grns (business_id);
create index grns_by_idx on public.grns (created_by);
create trigger audit after insert or update or delete on public.grns for each row execute function app.audit_row();

create table public.grn_items (
  id           uuid primary key default app.uuid7(),
  grn_id       uuid not null references public.grns (id),
  product_id   uuid not null references public.products (id),
  po_item_id   uuid references public.po_items (id),
  batch_id     uuid not null references public.product_batches (id),
  batch_no     text not null,
  expiry       date,
  qty          numeric(12, 3) not null check (qty > 0),
  free_qty     numeric(12, 3) not null default 0 check (free_qty >= 0),
  cost_paise   bigint not null check (cost_paise >= 0),   -- pre-GST per unit
  gst_pct      numeric(5, 2) not null default 0,
  mrp_paise    bigint
);
create index grn_items_grn_idx on public.grn_items (grn_id);
create index grn_items_product_idx on public.grn_items (product_id);
create index grn_items_po_item_idx on public.grn_items (po_item_id);
create index grn_items_batch_idx on public.grn_items (batch_id);

-- Opening stock, stock take, write-off, manual adjustment.
create table public.stock_adjustments (
  id           uuid primary key default app.uuid7(),
  business_id  uuid not null references public.businesses (id),
  branch_id    uuid not null references public.branches (id),
  number       text not null unique,
  kind         text not null check (kind in ('opening', 'stock_take', 'writeoff', 'adjustment')),
  reason       text,
  created_by   uuid references public.staff_profiles (id),
  created_at   timestamptz not null default now()
);
create index stock_adjustments_branch_idx on public.stock_adjustments (branch_id, created_at desc);
create index stock_adjustments_business_idx on public.stock_adjustments (business_id);
create index stock_adjustments_by_idx on public.stock_adjustments (created_by);

create table public.stock_adjustment_items (
  id             uuid primary key default app.uuid7(),
  adjustment_id  uuid not null references public.stock_adjustments (id),
  product_id     uuid not null references public.products (id),
  batch_id       uuid not null references public.product_batches (id),
  system_qty     numeric(12, 3) not null,
  counted_qty    numeric(12, 3),
  qty_delta      numeric(12, 3) not null,
  reason         text check (reason is null or reason in ('expired', 'damaged', 'lost', 'sample', 'count', 'opening', 'other'))
);
create index stock_adjustment_items_adj_idx on public.stock_adjustment_items (adjustment_id);
create index stock_adjustment_items_product_idx on public.stock_adjustment_items (product_id);
create index stock_adjustment_items_batch_idx on public.stock_adjustment_items (batch_id);

create table public.stock_transfers (
  id              uuid primary key default app.uuid7(),
  business_id     uuid not null references public.businesses (id),
  number          text not null unique,
  from_branch_id  uuid not null references public.branches (id),
  to_branch_id    uuid not null references public.branches (id),
  status          text not null default 'requested' check (status in ('requested', 'dispatched', 'received', 'cancelled')),
  notes           text,
  requested_by    uuid references public.staff_profiles (id),
  requested_at    timestamptz not null default now(),
  dispatched_by   uuid references public.staff_profiles (id),
  dispatched_at   timestamptz,
  received_by     uuid references public.staff_profiles (id),
  received_at     timestamptz,
  check (from_branch_id <> to_branch_id)
);
create index stock_transfers_from_idx on public.stock_transfers (from_branch_id, status);
create index stock_transfers_to_idx on public.stock_transfers (to_branch_id, status);
create index stock_transfers_business_idx on public.stock_transfers (business_id);
create index stock_transfers_req_idx on public.stock_transfers (requested_by);
create index stock_transfers_disp_idx on public.stock_transfers (dispatched_by);
create index stock_transfers_recv_idx on public.stock_transfers (received_by);
create trigger audit after insert or update or delete on public.stock_transfers for each row execute function app.audit_row();

create table public.stock_transfer_items (     -- what was asked for
  id           uuid primary key default app.uuid7(),
  transfer_id  uuid not null references public.stock_transfers (id),
  product_id   uuid not null references public.products (id),
  qty          numeric(12, 3) not null check (qty > 0)
);
create index stock_transfer_items_transfer_idx on public.stock_transfer_items (transfer_id);
create index stock_transfer_items_product_idx on public.stock_transfer_items (product_id);

create table public.stock_transfer_lines (     -- what was sent, batch by batch, and what arrived
  id                uuid primary key default app.uuid7(),
  transfer_id       uuid not null references public.stock_transfers (id),
  product_id        uuid not null references public.products (id),
  batch_id          uuid not null references public.product_batches (id),
  qty_dispatched    numeric(12, 3) not null check (qty_dispatched > 0),
  qty_received      numeric(12, 3) check (qty_received is null or qty_received between 0 and qty_dispatched),
  dest_batch_id     uuid references public.product_batches (id),
  discrepancy_note  text
);
create index stock_transfer_lines_transfer_idx on public.stock_transfer_lines (transfer_id);
create index stock_transfer_lines_product_idx on public.stock_transfer_lines (product_id);
create index stock_transfer_lines_batch_idx on public.stock_transfer_lines (batch_id);
create index stock_transfer_lines_dest_idx on public.stock_transfer_lines (dest_batch_id);

-- ───────────── Helpers ─────────────
/** Staff id when the signed-in staff member has pharmacy.<action> in this branch; raises otherwise. */
create or replace function app.stock_gate(p_branch uuid, p_action text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.has_perm('pharmacy', p_action) then raise exception 'You don''t have permission for this stock action' using errcode = '42501'; end if;
  if p_branch not in (select app.accessible_branch_ids()) then raise exception 'You don''t work at that branch' using errcode = '42501'; end if;
  return app.staff_id();
end;
$$;

/** Finds or creates the batch a receipt goes into. Non-batch-tracked products share one '-' batch per branch. */
create or replace function app.batch_for(p_branch uuid, p_product uuid, p_batch_no text, p_expiry date, p_cost bigint, p_mrp bigint)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_p public.products;
  v_no text;
  v_exp date;
  v_id uuid;
begin
  select * into v_p from public.products where id = p_product;
  if v_p.id is null or v_p.business_id <> (select business_id from public.branches where id = p_branch) then raise exception 'Unknown product'; end if;
  if v_p.batch_tracked then
    v_no := upper(nullif(trim(p_batch_no), ''));
    if v_no is null then raise exception '% needs a batch number', v_p.name using errcode = '23514'; end if;
    v_exp := p_expiry;
  else
    v_no := '-';
    v_exp := null;
  end if;
  select id into v_id from public.product_batches
   where branch_id = p_branch and product_id = p_product and batch_no = v_no and coalesce(expiry, 'infinity'::date) = coalesce(v_exp, 'infinity'::date);
  if v_id is null then
    insert into public.product_batches (business_id, branch_id, product_id, batch_no, expiry, cost_paise, mrp_paise)
    values (v_p.business_id, p_branch, p_product, v_no, v_exp, coalesce(p_cost, v_p.cost_paise), coalesce(p_mrp, v_p.mrp_paise))
    returning id into v_id;
  elsif p_cost is not null then
    update public.product_batches set cost_paise = p_cost, mrp_paise = coalesce(p_mrp, mrp_paise) where id = v_id;
  end if;
  return v_id;
end;
$$;

create or replace function app.stock_post(p_batch uuid, p_movement text, p_qty numeric, p_ref_table text, p_ref_id uuid, p_note text, p_staff uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  b public.product_batches;
  v_id uuid;
  v_name text;
begin
  select * into b from public.product_batches where id = p_batch for update;
  if b.id is null then raise exception 'Unknown batch'; end if;
  if b.qty_on_hand + p_qty < 0 then
    select name into v_name from public.products where id = b.product_id;
    raise exception 'Only % of % in batch %', trim(trailing '.' from trim(trailing '0' from b.qty_on_hand::text)), v_name, b.batch_no using errcode = '23514';
  end if;
  insert into public.stock_ledger (business_id, branch_id, product_id, batch_id, movement, qty, unit_cost_paise, ref_table, ref_id, note, created_by)
  values (b.business_id, b.branch_id, b.product_id, b.id, p_movement, p_qty, b.cost_paise, p_ref_table, p_ref_id, nullif(trim(p_note), ''), p_staff)
  returning id into v_id;
  return v_id;
end;
$$;

/**
 * Takes p_qty out of a branch's stock, earliest expiry first (FEFO), skipping expired batches.
 * With p_batch it takes only from that batch. Raises when there isn't enough.
 */
create or replace function app.stock_take_fefo(p_branch uuid, p_product uuid, p_qty numeric, p_batch uuid, p_movement text,
  p_ref_table text, p_ref_id uuid, p_staff uuid, p_on date default null)
returns void language plpgsql security definer set search_path = '' as $$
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
      trim(trailing '.' from trim(trailing '0' from v_avail::text)), v_unit, v_name using errcode = '23514';
  end if;
  for b in select id, qty_on_hand from public.product_batches
            where branch_id = p_branch and product_id = p_product and qty_on_hand > 0 and (expiry is null or expiry >= v_on)
            order by expiry nulls last, received_at, id for update loop
    exit when v_left <= 0;
    perform app.stock_post(b.id, p_movement, -least(b.qty_on_hand, v_left), p_ref_table, p_ref_id, null, p_staff);
    v_left := v_left - least(b.qty_on_hand, v_left);
  end loop;
end;
$$;

-- ───────────── Purchase orders ─────────────
/** Creates (p_po null) or replaces the lines of a draft PO. Items: [{product_id, qty, rate_paise, gst_pct}]. */
create or replace function public.save_purchase_order(p_po uuid, p_branch uuid, p_vendor uuid, p_expected date, p_notes text, p_items jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := app.stock_gate(p_branch, 'create');
  v_business uuid := (select business_id from public.branches where id = p_branch);
  v_po public.purchase_orders;
  v_rev integer;
  v_item jsonb;
  v_sort integer := 0;
  v_total bigint := 0;
begin
  if not exists (select 1 from public.vendors where id = p_vendor and business_id = v_business) then raise exception 'Unknown vendor'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one product' using errcode = '23514'; end if;
  if p_po is null then
    insert into public.purchase_orders (business_id, branch_id, vendor_id, number, order_date, expected_date, notes, created_by)
    values (v_business, p_branch, p_vendor, app.next_stock_number(p_branch, 'po'), app.branch_date(p_branch, now()), p_expected, nullif(trim(p_notes), ''), v_staff)
    returning * into v_po;
    v_rev := 1;
  else
    select * into v_po from public.purchase_orders where id = p_po and branch_id = p_branch for update;
    if v_po.id is null then raise exception 'Purchase order not found'; end if;
    if v_po.status <> 'draft' then raise exception 'Only draft orders can be edited' using errcode = '23514'; end if;
    v_rev := v_po.revision + 1;
    update public.purchase_orders set vendor_id = p_vendor, expected_date = p_expected, notes = nullif(trim(p_notes), ''), revision = v_rev where id = v_po.id;
  end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sort := v_sort + 1;
    if not exists (select 1 from public.products where id = (v_item->>'product_id')::uuid and business_id = v_business) then raise exception 'Unknown product'; end if;
    insert into public.po_items (po_id, revision, sort, product_id, qty, rate_paise, gst_pct)
    values (v_po.id, v_rev, v_sort, (v_item->>'product_id')::uuid, (v_item->>'qty')::numeric, coalesce((v_item->>'rate_paise')::bigint, 0), coalesce((v_item->>'gst_pct')::numeric, 0));
    v_total := v_total + round((v_item->>'qty')::numeric * coalesce((v_item->>'rate_paise')::bigint, 0) * (1 + coalesce((v_item->>'gst_pct')::numeric, 0) / 100));
  end loop;
  update public.purchase_orders set total_paise = v_total where id = v_po.id;
  return v_po.id;
end;
$$;

create or replace function public.set_purchase_order_status(p_po uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_po public.purchase_orders;
begin
  select * into v_po from public.purchase_orders where id = p_po for update;
  if v_po.id is null then raise exception 'Purchase order not found'; end if;
  perform app.stock_gate(v_po.branch_id, 'edit');
  if not (
    (v_po.status = 'draft' and p_status in ('sent', 'cancelled'))
    or (v_po.status = 'sent' and p_status in ('draft', 'cancelled', 'closed'))
    or (v_po.status = 'partial' and p_status = 'closed')
  ) then
    raise exception 'Can''t change a % order to %', v_po.status, p_status using errcode = '23514';
  end if;
  update public.purchase_orders set status = p_status where id = p_po;
end;
$$;

-- ───────────── Receiving (GRN) ─────────────
/**
 * Receives stock (against a PO or direct). Items: [{product_id, po_item_id?, batch_no?, expiry?, qty, free_qty?, cost_paise, gst_pct?, mrp_paise?}]
 * Creates/updates batches, posts 'purchase' to the ledger, advances the PO and records the last cost on the product.
 */
create or replace function public.receive_stock(p_branch uuid, p_vendor uuid, p_po uuid, p_vendor_invoice_no text, p_vendor_invoice_date date, p_notes text, p_items jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := app.stock_gate(p_branch, 'create');
  v_business uuid := (select business_id from public.branches where id = p_branch);
  v_po public.purchase_orders;
  v_grn uuid;
  v_item jsonb;
  v_batch uuid;
  v_qty numeric;
  v_free numeric;
  v_cost bigint;
  v_total bigint := 0;
begin
  if p_vendor is not null and not exists (select 1 from public.vendors where id = p_vendor and business_id = v_business) then raise exception 'Unknown vendor'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one product' using errcode = '23514'; end if;
  if p_po is not null then
    select * into v_po from public.purchase_orders where id = p_po and branch_id = p_branch for update;
    if v_po.id is null then raise exception 'Purchase order not found'; end if;
    if v_po.status not in ('sent', 'partial', 'draft') then raise exception 'This order is % and can''t be received', v_po.status using errcode = '23514'; end if;
  end if;
  insert into public.grns (business_id, branch_id, vendor_id, po_id, number, vendor_invoice_no, vendor_invoice_date, notes, created_by)
  values (v_business, p_branch, coalesce(p_vendor, v_po.vendor_id), p_po, app.next_stock_number(p_branch, 'grn'), nullif(trim(p_vendor_invoice_no), ''), p_vendor_invoice_date, nullif(trim(p_notes), ''), v_staff)
  returning id into v_grn;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'qty')::numeric;
    v_free := coalesce((v_item->>'free_qty')::numeric, 0);
    v_cost := coalesce((v_item->>'cost_paise')::bigint, 0);
    if v_qty is null or v_qty <= 0 then raise exception 'Received quantity must be more than zero' using errcode = '23514'; end if;
    if (v_item->>'expiry') is not null and (v_item->>'expiry')::date < app.branch_date(p_branch, now()) then
      raise exception 'Batch % has already expired', v_item->>'batch_no' using errcode = '23514';
    end if;
    v_batch := app.batch_for(p_branch, (v_item->>'product_id')::uuid, v_item->>'batch_no', (v_item->>'expiry')::date, v_cost, (v_item->>'mrp_paise')::bigint);
    insert into public.grn_items (grn_id, product_id, po_item_id, batch_id, batch_no, expiry, qty, free_qty, cost_paise, gst_pct, mrp_paise)
    select v_grn, b.product_id, (v_item->>'po_item_id')::uuid, b.id, b.batch_no, b.expiry, v_qty, v_free, v_cost, coalesce((v_item->>'gst_pct')::numeric, 0), (v_item->>'mrp_paise')::bigint
      from public.product_batches b where b.id = v_batch;
    perform app.stock_post(v_batch, 'purchase', v_qty + v_free, 'grns', v_grn, null, v_staff);
    update public.products set cost_paise = v_cost, mrp_paise = coalesce((v_item->>'mrp_paise')::bigint, mrp_paise) where id = (v_item->>'product_id')::uuid and v_cost > 0;
    if (v_item->>'po_item_id') is not null then
      update public.po_items set received_qty = received_qty + v_qty where id = (v_item->>'po_item_id')::uuid and po_id = p_po;
    end if;
    v_total := v_total + round(v_qty * v_cost * (1 + coalesce((v_item->>'gst_pct')::numeric, 0) / 100));
  end loop;
  update public.grns set total_paise = v_total where id = v_grn;

  if p_po is not null then
    update public.purchase_orders po set status = case
        when not exists (select 1 from public.po_items i where i.po_id = po.id and i.revision = po.revision and i.received_qty < i.qty) then 'closed'
        else 'partial' end
     where po.id = p_po;
  end if;
  return v_grn;
end;
$$;

-- ───────────── Opening stock, stock take, write-off, adjustment ─────────────
/**
 * p_kind 'opening': [{product_id, batch_no?, expiry?, qty, cost_paise?}]   (adds stock)
 *        'writeoff': [{batch_id, qty, reason}]                              (removes stock)
 *        'stock_take': [{batch_id, counted_qty}]                            (sets stock to the count)
 *        'adjustment': [{batch_id, qty_delta}]                              (signed correction, needs pharmacy.approve)
 */
create or replace function public.adjust_stock(p_branch uuid, p_kind text, p_reason text, p_items jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := app.stock_gate(p_branch, case when p_kind = 'adjustment' then 'approve' else 'edit' end);
  v_business uuid := (select business_id from public.branches where id = p_branch);
  v_adj uuid;
  v_item jsonb;
  b public.product_batches;
  v_batch uuid;
  v_delta numeric;
  v_movement text := case p_kind when 'opening' then 'opening' when 'writeoff' then 'writeoff' else 'adjustment' end;
begin
  if p_kind not in ('opening', 'stock_take', 'writeoff', 'adjustment') then raise exception 'Unknown adjustment'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one line' using errcode = '23514'; end if;
  if p_kind = 'adjustment' and coalesce(trim(p_reason), '') = '' then
    raise exception 'Give a reason for the adjustment' using errcode = '23514';
  end if;
  insert into public.stock_adjustments (business_id, branch_id, number, kind, reason, created_by)
  values (v_business, p_branch, app.next_stock_number(p_branch, 'adj'), p_kind, nullif(trim(p_reason), ''), v_staff)
  returning id into v_adj;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if p_kind = 'opening' then
      if coalesce((v_item->>'qty')::numeric, 0) <= 0 then raise exception 'Opening quantity must be more than zero' using errcode = '23514'; end if;
      v_batch := app.batch_for(p_branch, (v_item->>'product_id')::uuid, v_item->>'batch_no', (v_item->>'expiry')::date, (v_item->>'cost_paise')::bigint, (v_item->>'mrp_paise')::bigint);
      v_delta := (v_item->>'qty')::numeric;
    else
      v_batch := (v_item->>'batch_id')::uuid;
    end if;
    select * into b from public.product_batches where id = v_batch and branch_id = p_branch;
    if b.id is null then raise exception 'That batch isn''t at this branch'; end if;
    if p_kind = 'writeoff' then
      v_delta := -abs((v_item->>'qty')::numeric);
    elsif p_kind = 'stock_take' then
      if (v_item->>'counted_qty')::numeric < 0 then raise exception 'Counts can''t be negative' using errcode = '23514'; end if;
      v_delta := (v_item->>'counted_qty')::numeric - b.qty_on_hand;
    elsif p_kind = 'adjustment' then
      v_delta := (v_item->>'qty_delta')::numeric;
    end if;
    insert into public.stock_adjustment_items (adjustment_id, product_id, batch_id, system_qty, counted_qty, qty_delta, reason)
    values (v_adj, b.product_id, b.id, b.qty_on_hand, (v_item->>'counted_qty')::numeric, coalesce(v_delta, 0),
            coalesce(nullif(v_item->>'reason', ''), case p_kind when 'opening' then 'opening' when 'stock_take' then 'count' else 'other' end));
    if coalesce(v_delta, 0) <> 0 then
      perform app.stock_post(b.id, v_movement, v_delta, 'stock_adjustments', v_adj, nullif(v_item->>'reason', ''), v_staff);
    end if;
  end loop;
  return v_adj;
end;
$$;

-- ───────────── Transfers ─────────────
create or replace function public.request_stock_transfer(p_from uuid, p_to uuid, p_items jsonb, p_notes text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid;
  v_business uuid := (select business_id from public.branches where id = p_to);
  v_id uuid;
  v_item jsonb;
begin
  if not app.has_perm('pharmacy', 'create') then raise exception 'You don''t have permission for this stock action' using errcode = '42501'; end if;
  if p_from not in (select app.accessible_branch_ids()) and p_to not in (select app.accessible_branch_ids()) then raise exception 'You don''t work at either branch' using errcode = '42501'; end if;
  if v_business is distinct from (select business_id from public.branches where id = p_from) or v_business <> app.staff_business_id() then raise exception 'Unknown branch'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one product' using errcode = '23514'; end if;
  v_staff := app.staff_id();
  insert into public.stock_transfers (business_id, number, from_branch_id, to_branch_id, notes, requested_by)
  values (v_business, app.next_stock_number(p_from, 'tr'), p_from, p_to, nullif(trim(p_notes), ''), v_staff)
  returning id into v_id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    if not exists (select 1 from public.products where id = (v_item->>'product_id')::uuid and business_id = v_business) then raise exception 'Unknown product'; end if;
    insert into public.stock_transfer_items (transfer_id, product_id, qty) values (v_id, (v_item->>'product_id')::uuid, (v_item->>'qty')::numeric);
  end loop;
  perform app.notify_staff(app.staff_in_role(p_from, 'pharmacist') || app.staff_in_role(p_from, 'branch_manager'), 'stock_transfer',
    'Stock requested', (select code from public.branches where id = p_to) || ' asked for ' || jsonb_array_length(p_items) || ' product(s)', '/inventory/transfers/' || v_id);
  return v_id;
end;
$$;

/** Sends stock: lines [{product_id, batch_id?, qty}] (no batch → FEFO). p_transfer null = direct dispatch without a request. */
create or replace function public.dispatch_stock_transfer(p_transfer uuid, p_from uuid, p_to uuid, p_lines jsonb, p_notes text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  t public.stock_transfers;
  v_staff uuid;
  v_line jsonb;
begin
  if p_transfer is not null then
    select * into t from public.stock_transfers where id = p_transfer for update;
    if t.id is null then raise exception 'Transfer not found'; end if;
    if t.status <> 'requested' then raise exception 'This transfer is already %', t.status using errcode = '23514'; end if;
  else
    if p_from = p_to then raise exception 'Choose two different branches' using errcode = '23514'; end if;
    if (select business_id from public.branches where id = p_to) is distinct from (select business_id from public.branches where id = p_from) then raise exception 'Unknown branch'; end if;
    perform app.stock_gate(p_from, 'edit');
    insert into public.stock_transfers (business_id, number, from_branch_id, to_branch_id, notes, requested_by)
    values ((select business_id from public.branches where id = p_from), app.next_stock_number(p_from, 'tr'), p_from, p_to, nullif(trim(p_notes), ''), app.staff_id())
    returning * into t;
  end if;
  v_staff := app.stock_gate(t.from_branch_id, 'edit');
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'Add at least one product' using errcode = '23514'; end if;

  for v_line in select * from jsonb_array_elements(p_lines) loop
    perform app.stock_take_fefo(t.from_branch_id, (v_line->>'product_id')::uuid, (v_line->>'qty')::numeric, (v_line->>'batch_id')::uuid,
      'transfer_out', 'stock_transfers', t.id, v_staff);
  end loop;
  -- One transfer line per batch actually taken.
  insert into public.stock_transfer_lines (transfer_id, product_id, batch_id, qty_dispatched)
  select t.id, s.product_id, s.batch_id, -sum(s.qty) from public.stock_ledger s
   where s.ref_table = 'stock_transfers' and s.ref_id = t.id and s.movement = 'transfer_out'
   group by s.product_id, s.batch_id;
  update public.stock_transfers set status = 'dispatched', dispatched_by = v_staff, dispatched_at = now(), notes = coalesce(nullif(trim(p_notes), ''), notes) where id = t.id;
  perform app.notify_staff(app.staff_in_role(t.to_branch_id, 'pharmacist') || app.staff_in_role(t.to_branch_id, 'branch_manager'), 'stock_transfer',
    'Stock on the way', t.number || ' from ' || (select code from public.branches where id = t.from_branch_id) || ' is in transit', '/inventory/transfers/' || t.id);
  return t.id;
end;
$$;

/** Receives a dispatched transfer: lines [{line_id, qty_received, note?}]. Missing lines are received in full. */
create or replace function public.receive_stock_transfer(p_transfer uuid, p_lines jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t public.stock_transfers;
  v_staff uuid;
  l record;
  v_got numeric;
  v_note text;
  b public.product_batches;
  v_dest uuid;
begin
  select * into t from public.stock_transfers where id = p_transfer for update;
  if t.id is null then raise exception 'Transfer not found'; end if;
  if t.status <> 'dispatched' then raise exception 'Only transfers in transit can be received' using errcode = '23514'; end if;
  v_staff := app.stock_gate(t.to_branch_id, 'create');
  for l in select * from public.stock_transfer_lines where transfer_id = t.id for update loop
    select (x->>'qty_received')::numeric, nullif(trim(x->>'note'), '') into v_got, v_note
      from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) x where (x->>'line_id')::uuid = l.id;
    v_got := coalesce(v_got, l.qty_dispatched);
    if v_got < 0 or v_got > l.qty_dispatched then raise exception 'Received quantity must be between 0 and what was sent' using errcode = '23514'; end if;
    if v_got < l.qty_dispatched and v_note is null then raise exception 'Note what happened to the missing stock' using errcode = '23514'; end if;
    select * into b from public.product_batches where id = l.batch_id;
    v_dest := app.batch_for(t.to_branch_id, b.product_id, case when b.batch_no = '-' then null else b.batch_no end, b.expiry, b.cost_paise, b.mrp_paise);
    if v_got > 0 then perform app.stock_post(v_dest, 'transfer_in', v_got, 'stock_transfers', t.id, null, v_staff); end if;
    update public.stock_transfer_lines set qty_received = v_got, dest_batch_id = v_dest, discrepancy_note = v_note where id = l.id;
  end loop;
  update public.stock_transfers set status = 'received', received_by = v_staff, received_at = now() where id = t.id;
end;
$$;

create or replace function public.cancel_stock_transfer(p_transfer uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t public.stock_transfers;
begin
  select * into t from public.stock_transfers where id = p_transfer for update;
  if t.id is null then raise exception 'Transfer not found'; end if;
  if t.status <> 'requested' then raise exception 'Only requests that haven''t been sent can be cancelled' using errcode = '23514'; end if;
  if not app.has_perm('pharmacy', 'create') or (t.from_branch_id not in (select app.accessible_branch_ids()) and t.to_branch_id not in (select app.accessible_branch_ids())) then
    raise exception 'You can''t cancel this transfer' using errcode = '42501';
  end if;
  update public.stock_transfers set status = 'cancelled' where id = t.id;
end;
$$;

-- ───────────── Sales: invoice product lines move stock ─────────────
/** A product line (kind 'product', ref_id = products.id) takes stock FEFO at the invoice's branch. */
create or replace function app.invoice_item_stock()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_inv public.invoices;
begin
  if new.kind <> 'product' or new.ref_id is null then return new; end if;
  select * into v_inv from public.invoices where id = new.invoice_id;
  if not exists (select 1 from public.products where id = new.ref_id and business_id = v_inv.business_id) then return new; end if;
  perform app.stock_take_fefo(v_inv.branch_id, new.ref_id, new.qty, null, 'sale', 'invoice_items', new.id, v_inv.created_by, v_inv.invoice_date);
  return new;
end;
$$;
create trigger invoice_item_stock after insert on public.invoice_items for each row execute function app.invoice_item_stock();

/** Voiding an invoice puts its products back into the batches they came from. */
create or replace function app.invoice_void_restock()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  s record;
begin
  if new.status = 'void' and old.status <> 'void' then
    for s in select l.batch_id, l.ref_id, sum(l.qty) as qty from public.stock_ledger l
              join public.invoice_items i on i.id = l.ref_id and i.invoice_id = new.id
             where l.ref_table = 'invoice_items' and l.movement in ('sale', 'sale_return')
             group by l.batch_id, l.ref_id having sum(l.qty) < 0 loop
      perform app.stock_post(s.batch_id, 'sale_return', -s.qty, 'invoice_items', s.ref_id, 'Invoice voided', new.voided_by);
    end loop;
  end if;
  return new;
end;
$$;
create trigger invoice_void_restock after update of status on public.invoices for each row execute function app.invoice_void_restock();

-- Prescription fulfilment link.
alter table public.prescriptions add column dispensed_invoice_id uuid references public.invoices (id);
alter table public.prescriptions add column dispensed_at timestamptz;
create index prescriptions_dispensed_invoice_idx on public.prescriptions (dispensed_invoice_id);

create or replace function public.mark_prescription_dispensed(p_rx uuid, p_invoice uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.prescriptions;
begin
  select * into r from public.prescriptions where id = p_rx for update;
  if r.id is null then raise exception 'Prescription not found'; end if;
  perform app.stock_gate(r.branch_id, 'create');
  if not exists (select 1 from public.invoices where id = p_invoice and patient_id = r.patient_id and status <> 'void') then raise exception 'That invoice isn''t for this patient'; end if;
  update public.prescriptions set dispensed_invoice_id = p_invoice, dispensed_at = now() where id = p_rx;
  -- Close any open "dispense" care task for this visit.
  update public.care_tasks set status = 'done', completed_at = now(), completed_by = app.staff_id(),
         report = coalesce(report, '{}'::jsonb) || jsonb_build_object('outcome', 'Dispensed with invoice ' || (select number from public.invoices where id = p_invoice))
   where kind = 'dispense' and status in ('open', 'in_progress') and patient_id = r.patient_id
     and (appointment_id is not distinct from r.appointment_id);
end;
$$;

-- ───────────── Read model ─────────────
create view public.stock_levels with (security_invoker = true) as
select b.business_id, b.branch_id, b.product_id,
       sum(b.qty_on_hand) as on_hand,
       sum(b.qty_on_hand) filter (where b.expiry is not null and b.expiry < current_date) as expired_qty,
       sum(b.qty_on_hand) filter (where b.expiry is not null and b.expiry >= current_date and b.expiry < current_date + 90) as expiring_qty,
       min(b.expiry) filter (where b.qty_on_hand > 0 and (b.expiry is null or b.expiry >= current_date)) as next_expiry,
       sum(b.qty_on_hand * b.cost_paise) as value_paise
  from public.product_batches b
 group by b.business_id, b.branch_id, b.product_id;

-- ───────────── RLS & grants ─────────────
revoke all on public.product_categories, public.vendors, public.products, public.product_branch_settings, public.product_batches,
  public.stock_ledger, public.inventory_series, public.purchase_orders, public.po_items, public.grns, public.grn_items,
  public.stock_adjustments, public.stock_adjustment_items, public.stock_transfers, public.stock_transfer_items,
  public.stock_transfer_lines, public.stock_levels from anon;
revoke all on public.inventory_series from authenticated;
grant select on public.product_categories, public.vendors, public.products, public.product_branch_settings, public.product_batches,
  public.stock_ledger, public.purchase_orders, public.po_items, public.grns, public.grn_items, public.stock_adjustments,
  public.stock_adjustment_items, public.stock_transfers, public.stock_transfer_items, public.stock_transfer_lines, public.stock_levels to authenticated;
grant insert, update on public.product_categories, public.vendors, public.products, public.product_branch_settings to authenticated;

alter table public.product_categories enable row level security;
alter table public.vendors enable row level security;
alter table public.products enable row level security;
alter table public.product_branch_settings enable row level security;
alter table public.product_batches enable row level security;
alter table public.stock_ledger enable row level security;
alter table public.inventory_series enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.po_items enable row level security;
alter table public.grns enable row level security;
alter table public.grn_items enable row level security;
alter table public.stock_adjustments enable row level security;
alter table public.stock_adjustment_items enable row level security;
alter table public.stock_transfers enable row level security;
alter table public.stock_transfer_items enable row level security;
alter table public.stock_transfer_lines enable row level security;

-- Products & categories: every staff member of the business can read (billing, Rx), pharmacy.edit writes.
create policy product_categories_select on public.product_categories for select to authenticated using (business_id = (select app.staff_business_id()));
create policy product_categories_write on public.product_categories for insert to authenticated with check (business_id = (select app.staff_business_id()) and (select app.has_perm('pharmacy', 'edit')));
create policy product_categories_update on public.product_categories for update to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('pharmacy', 'edit'))) with check (business_id = (select app.staff_business_id()));
create policy products_select on public.products for select to authenticated using (business_id = (select app.staff_business_id()));
create policy products_insert on public.products for insert to authenticated with check (business_id = (select app.staff_business_id()) and (select app.has_perm('pharmacy', 'edit')));
create policy products_update on public.products for update to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('pharmacy', 'edit'))) with check (business_id = (select app.staff_business_id()));
create policy vendors_select on public.vendors for select to authenticated using (business_id = (select app.staff_business_id()) and (select app.has_perm('pharmacy', 'view')));
create policy vendors_insert on public.vendors for insert to authenticated with check (business_id = (select app.staff_business_id()) and (select app.has_perm('pharmacy', 'edit')));
create policy vendors_update on public.vendors for update to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('pharmacy', 'edit'))) with check (business_id = (select app.staff_business_id()));
create policy product_branch_settings_select on public.product_branch_settings for select to authenticated using (branch_id in (select app.accessible_branch_ids()));
create policy product_branch_settings_insert on public.product_branch_settings for insert to authenticated
  with check (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('pharmacy', 'edit')));
create policy product_branch_settings_update on public.product_branch_settings for update to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('pharmacy', 'edit'))) with check (branch_id in (select app.accessible_branch_ids()));

-- Stock: readable in your branches. Batches are also readable by billing staff (to see what's in stock while invoicing).
create policy product_batches_select on public.product_batches for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and ((select app.has_perm('pharmacy', 'view')) or (select app.has_perm('billing', 'create'))));
create policy stock_ledger_select on public.stock_ledger for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('pharmacy', 'view')));
create policy purchase_orders_select on public.purchase_orders for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('pharmacy', 'view')));
create policy po_items_select on public.po_items for select to authenticated
  using (exists (select 1 from public.purchase_orders po where po.id = po_id));
create policy grns_select on public.grns for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('pharmacy', 'view')));
create policy grn_items_select on public.grn_items for select to authenticated
  using (exists (select 1 from public.grns g where g.id = grn_id));
create policy stock_adjustments_select on public.stock_adjustments for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and (select app.has_perm('pharmacy', 'view')));
create policy stock_adjustment_items_select on public.stock_adjustment_items for select to authenticated
  using (exists (select 1 from public.stock_adjustments a where a.id = adjustment_id));
-- Transfers are visible to both ends.
create policy stock_transfers_select on public.stock_transfers for select to authenticated
  using ((select app.has_perm('pharmacy', 'view')) and (from_branch_id in (select app.accessible_branch_ids()) or to_branch_id in (select app.accessible_branch_ids())));
create policy stock_transfer_items_select on public.stock_transfer_items for select to authenticated
  using (exists (select 1 from public.stock_transfers t where t.id = transfer_id));
create policy stock_transfer_lines_select on public.stock_transfer_lines for select to authenticated
  using (exists (select 1 from public.stock_transfers t where t.id = transfer_id));

revoke all on function app.stock_gate(uuid, text), app.batch_for(uuid, uuid, text, date, bigint, bigint),
  app.stock_post(uuid, text, numeric, text, uuid, text, uuid), app.stock_take_fefo(uuid, uuid, numeric, uuid, text, text, uuid, uuid, date),
  app.next_stock_number(uuid, text), app.stock_ledger_apply(), app.invoice_item_stock(), app.invoice_void_restock() from public, anon, authenticated;
revoke all on function public.save_purchase_order(uuid, uuid, uuid, date, text, jsonb), public.set_purchase_order_status(uuid, text),
  public.receive_stock(uuid, uuid, uuid, text, date, text, jsonb), public.adjust_stock(uuid, text, text, jsonb),
  public.request_stock_transfer(uuid, uuid, jsonb, text), public.dispatch_stock_transfer(uuid, uuid, uuid, jsonb, text),
  public.receive_stock_transfer(uuid, jsonb), public.cancel_stock_transfer(uuid), public.mark_prescription_dispensed(uuid, uuid) from public, anon;
grant execute on function public.save_purchase_order(uuid, uuid, uuid, date, text, jsonb), public.set_purchase_order_status(uuid, text),
  public.receive_stock(uuid, uuid, uuid, text, date, text, jsonb), public.adjust_stock(uuid, text, text, jsonb),
  public.request_stock_transfer(uuid, uuid, jsonb, text), public.dispatch_stock_transfer(uuid, uuid, uuid, jsonb, text),
  public.receive_stock_transfer(uuid, jsonb), public.cancel_stock_transfer(uuid), public.mark_prescription_dispensed(uuid, uuid) to authenticated;

-- Doctors inject fillers/toxins themselves: they record what they used.
insert into public.role_permissions (role_key, module, action) values ('doctor', 'pharmacy', 'consume') on conflict do nothing;
