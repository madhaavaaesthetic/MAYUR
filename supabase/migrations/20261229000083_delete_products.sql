-- 29 Dec 2026: delete products from Pharmacy → Products (one or many at once).
--
-- A product that has never been used (no stock, purchase, transfer, bill, prescription, plan, task,
-- shop order, …) is removed for good. A product with any history is archived instead, so the
-- stock ledger, GRNs, bills and past prescriptions still show what was used: it disappears from the
-- product list and every picker (is_active = false), its shop listing is hidden, and its SKU and
-- barcode become free for a new product. Archived products can be restored.
-- Needs pharmacy.delete (Center Head, Pharmacist; super admin has everything). Products are shared
-- by every branch of the business, so there is no branch filter. The audit trigger logs each change.

alter table public.products
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references public.staff_profiles (id);

-- An archived product no longer holds its SKU / barcode.
drop index if exists public.products_sku_unique;
drop index if exists public.products_barcode_unique;
create unique index products_sku_unique on public.products (business_id, lower(sku)) where sku is not null and archived_at is null;
create unique index products_barcode_unique on public.products (business_id, barcode) where barcode is not null and archived_at is null;

/** True when anything in the system points at the product, so deleting it would break history. */
create or replace function app.product_in_use(p uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.stock_ledger where product_id = p)
      or exists (select 1 from public.product_batches where product_id = p)
      or exists (select 1 from public.po_items where product_id = p)
      or exists (select 1 from public.grn_items where product_id = p)
      or exists (select 1 from public.stock_adjustment_items where product_id = p)
      or exists (select 1 from public.stock_transfer_items where product_id = p)
      or exists (select 1 from public.stock_transfer_lines where product_id = p)
      or exists (select 1 from public.staff_issue_reports where product_id = p)
      or exists (select 1 from public.shop_items where product_id = p)
      or exists (select 1 from public.shop_notify_requests where product_id = p)
      or exists (select 1 from public.shop_order_items where product_id = p)
      or exists (select 1 from public.invoice_items where ref_id = p)
      or exists (select 1 from public.treatment_plan_items where ref_id = p)
      or exists (select 1 from public.discount_caps where ref_id = p)
      or exists (select 1 from public.prescriptions where items::text like '%' || p::text || '%')
      or exists (select 1 from public.rx_templates where items::text like '%' || p::text || '%')
      or exists (select 1 from public.treatment_records where products::text like '%' || p::text || '%')
      or exists (select 1 from public.care_tasks where details::text like '%' || p::text || '%' or report::text like '%' || p::text || '%')
      or exists (select 1 from public.consultations where data::text like '%' || p::text || '%')
      or exists (select 1 from public.consumption_recipes where items::text like '%' || p::text || '%')
      or exists (select 1 from public.stock_requests where items::text like '%' || p::text || '%')
      or exists (select 1 from public.stock_issues where items::text like '%' || p::text || '%')
      or exists (select 1 from public.quotations where items::text like '%' || p::text || '%')
      or exists (select 1 from public.shop_carts where items::text like '%' || p::text || '%')
      or exists (select 1 from public.invoice_revisions where previous::text like '%' || p::text || '%')
      or exists (select 1 from public.package_adjustments where detail::text like '%' || p::text || '%');
$$;
revoke all on function app.product_in_use(uuid) from public, anon;

/** Deletes the given products: unused ones for good, used ones archived. Returns {deleted, archived}. */
create or replace function public.delete_products(p_ids uuid[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_biz uuid := app.staff_business_id();
  v_staff uuid := app.staff_id();
  v_id uuid;
  v_deleted int := 0;
  v_archived int := 0;
begin
  if v_biz is null or not app.has_perm('pharmacy', 'delete') then
    raise exception 'You don''t have permission to delete products' using errcode = '42501';
  end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then return jsonb_build_object('deleted', 0, 'archived', 0); end if;
  if array_length(p_ids, 1) > 500 then raise exception 'Delete at most 500 products at a time' using errcode = '22023'; end if;

  for v_id in
    select id from public.products where id = any (p_ids) and business_id = v_biz and archived_at is null for update
  loop
    if app.product_in_use(v_id) then
      update public.products set is_active = false, archived_at = now(), archived_by = v_staff where id = v_id;
      update public.shop_items set visible = false where product_id = v_id;
      v_archived := v_archived + 1;
    else
      delete from public.product_branch_settings where product_id = v_id;
      delete from public.products where id = v_id;
      v_deleted := v_deleted + 1;
    end if;
  end loop;
  return jsonb_build_object('deleted', v_deleted, 'archived', v_archived);
end;
$$;
revoke all on function public.delete_products(uuid[]) from public, anon;
grant execute on function public.delete_products(uuid[]) to authenticated;

/** Brings an archived product back (as active). Fails with 23505 if its SKU / barcode was reused meanwhile. */
create or replace function public.restore_product(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app.has_perm('pharmacy', 'delete') then
    raise exception 'You don''t have permission to restore products' using errcode = '42501';
  end if;
  update public.products set archived_at = null, archived_by = null, is_active = true
   where id = p_id and business_id = app.staff_business_id() and archived_at is not null;
  if not found then raise exception 'Product not found' using errcode = 'P0002'; end if;
end;
$$;
revoke all on function public.restore_product(uuid) from public, anon;
grant execute on function public.restore_product(uuid) to authenticated;
