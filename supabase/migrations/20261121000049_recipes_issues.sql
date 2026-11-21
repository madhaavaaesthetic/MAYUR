-- 049 · Inventory leftovers (PRD §6.9): consumption recipes per service and internal stock issue.
-- Recipes prefill "products & consumables used" on the treatment record; the record can save what was
-- actually used as the new standard. Issuing stock to a person or room posts 'internal_issue' (FEFO)
-- and records who received it (SOP 7.2 "Stock Issuance", 7.3 "Record stock issued").

create table public.consumption_recipes (
  service_id   uuid primary key references public.services (id),
  business_id  uuid not null references public.businesses (id),
  items        jsonb not null check (jsonb_typeof(items) = 'array'),   -- [{product_id, qty}]
  updated_by   uuid references public.staff_profiles (id),
  updated_at   timestamptz not null default now()
);
create index consumption_recipes_business_idx on public.consumption_recipes (business_id);
create index consumption_recipes_updated_by_idx on public.consumption_recipes (updated_by);

create or replace function public.save_consumption_recipe(p_service uuid, p_items jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_business uuid := app.staff_business_id();
  v_item jsonb;
begin
  if not (app.has_perm('clinical', 'treat') or app.has_perm('pharmacy', 'edit') or app.has_perm('catalog', 'edit')) then
    raise exception 'You can''t change standard consumables' using errcode = '42501';
  end if;
  if not exists (select 1 from public.services where id = p_service and business_id = v_business) then raise exception 'Unknown service'; end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception 'Invalid items'; end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    if not exists (select 1 from public.products where id = (v_item->>'product_id')::uuid and business_id = v_business) then raise exception 'Unknown product'; end if;
    if coalesce((v_item->>'qty')::numeric, 0) <= 0 then raise exception 'Quantities must be more than zero' using errcode = '23514'; end if;
  end loop;
  insert into public.consumption_recipes (service_id, business_id, items, updated_by)
  values (p_service, v_business, p_items, app.staff_id())
  on conflict (service_id) do update set items = excluded.items, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

create table public.stock_issues (
  id            uuid primary key default app.uuid7(),
  business_id   uuid not null references public.businesses (id),
  branch_id     uuid not null references public.branches (id),
  number        text not null unique,
  issued_to     uuid references public.staff_profiles (id),
  room_id       uuid references public.rooms (id),
  request_id    uuid references public.stock_requests (id),
  note          text,
  items         jsonb not null,             -- [{product_id, qty}] as asked; batches are in the ledger
  issued_by     uuid not null references public.staff_profiles (id),
  created_at    timestamptz not null default now(),
  check (issued_to is not null or room_id is not null)
);
create index stock_issues_branch_idx on public.stock_issues (branch_id, created_at desc);
create index stock_issues_business_idx on public.stock_issues (business_id);
create index stock_issues_to_idx on public.stock_issues (issued_to);
create index stock_issues_room_idx on public.stock_issues (room_id);
create index stock_issues_request_idx on public.stock_issues (request_id);
create index stock_issues_by_idx on public.stock_issues (issued_by);

/** Issues consumables to a staff member or room (earliest expiry first); closes the linked stock request. */
create or replace function public.issue_stock(p_branch uuid, p_items jsonb, p_issued_to uuid, p_room uuid, p_note text, p_request uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_staff uuid := app.stock_gate(p_branch, 'edit');
  v_business uuid := (select business_id from public.branches where id = p_branch);
  v_id uuid;
  v_item jsonb;
begin
  if p_issued_to is null and p_room is null then raise exception 'Choose who or which room receives the stock' using errcode = '23514'; end if;
  if p_issued_to is not null and not exists (select 1 from public.staff_profiles where id = p_issued_to and business_id = v_business) then raise exception 'Unknown staff member'; end if;
  if p_room is not null and not exists (select 1 from public.rooms where id = p_room and branch_id = p_branch) then raise exception 'That room isn''t at this branch'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Add at least one product' using errcode = '23514'; end if;
  insert into public.stock_issues (business_id, branch_id, number, issued_to, room_id, request_id, note, items, issued_by)
  values (v_business, p_branch, app.next_stock_number(p_branch, 'use'), p_issued_to, p_room, p_request, nullif(trim(p_note), ''), p_items, v_staff)
  returning id into v_id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    perform app.stock_take_fefo(p_branch, (v_item->>'product_id')::uuid, (v_item->>'qty')::numeric, (v_item->>'batch_id')::uuid, 'internal_issue', 'stock_issues', v_id, v_staff);
  end loop;
  if p_request is not null then
    perform public.handle_stock_request(p_request, 'issued', coalesce(nullif(trim(p_note), ''), 'Issued from stock'), null);
  end if;
  return v_id;
end;
$$;

revoke all on public.consumption_recipes, public.stock_issues from anon;
revoke insert, update, delete, truncate on public.consumption_recipes, public.stock_issues from authenticated;
grant select on public.consumption_recipes, public.stock_issues to authenticated;
alter table public.consumption_recipes enable row level security;
alter table public.stock_issues enable row level security;
create policy consumption_recipes_select on public.consumption_recipes for select to authenticated using (business_id = (select app.staff_business_id()));
create policy stock_issues_select on public.stock_issues for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()) and ((select app.has_perm('pharmacy', 'view')) or issued_to = (select app.staff_id())));

revoke all on function public.save_consumption_recipe(uuid, jsonb), public.issue_stock(uuid, jsonb, uuid, uuid, text, uuid) from public, anon;
grant execute on function public.save_consumption_recipe(uuid, jsonb), public.issue_stock(uuid, jsonb, uuid, uuid, text, uuid) to authenticated;
