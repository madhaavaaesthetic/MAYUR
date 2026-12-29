-- 29 Dec 2026: record or correct the expiry date of a stock batch.
--
-- Some opening-stock batches were entered without an expiry, so no expiry showed for them anywhere.
-- Batches are only written by stock functions (there is no UPDATE policy), so this is one more.
-- Filling in a missing expiry needs pharmacy.edit at that branch; changing an expiry that is already
-- recorded needs pharmacy.approve, because it decides whether stock counts as expired. Each change is
-- written to the audit log with the old and new date.

create or replace function public.set_batch_expiry(p_batch uuid, p_expiry date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v public.product_batches;
begin
  select * into v from public.product_batches where id = p_batch for update;
  if v.id is null then raise exception 'Batch not found' using errcode = 'P0002'; end if;
  perform app.stock_gate(v.branch_id, 'edit');
  if p_expiry is null or p_expiry < date '2000-01-01' or p_expiry > date '2100-12-31' then
    raise exception 'Enter a real expiry date' using errcode = '22023';
  end if;
  if v.expiry is not distinct from p_expiry then return; end if;
  if v.expiry is not null and not app.has_perm('pharmacy', 'approve') then
    raise exception 'Only the Center Head or pharmacist can change an expiry that is already recorded' using errcode = '42501';
  end if;
  if exists (select 1 from public.product_batches b where b.branch_id = v.branch_id and b.product_id = v.product_id
             and b.batch_no = v.batch_no and b.expiry = p_expiry and b.id <> v.id) then
    raise exception 'This branch already has batch % with that expiry', v.batch_no using errcode = '23505';
  end if;
  update public.product_batches set expiry = p_expiry where id = p_batch;
  insert into public.audit_logs (actor_user_id, actor_staff_id, action, table_name, row_id, business_id, branch_id, before, after)
  values (auth.uid(), app.staff_id(), 'UPDATE', 'product_batches', v.id::text, v.business_id, v.branch_id,
          jsonb_build_object('expiry', v.expiry), jsonb_build_object('expiry', p_expiry));
end;
$$;
revoke all on function public.set_batch_expiry(uuid, date) from public, anon;
grant execute on function public.set_batch_expiry(uuid, date) to authenticated;
