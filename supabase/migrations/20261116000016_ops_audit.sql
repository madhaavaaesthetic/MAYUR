-- 016 · Ops: append-only audit log + generic trigger, settings, DPDP data requests.
-- Numbered 016 to match IMPLEMENTATION.md §4; applied in M1 so every later table can attach the audit trigger.

create table public.audit_logs (
  id              bigint generated always as identity primary key,
  at              timestamptz not null default now(),
  actor_user_id   uuid,
  actor_staff_id  uuid,
  action          text not null check (action in ('INSERT', 'UPDATE', 'DELETE')),
  table_name      text not null,
  row_id          text,
  business_id     uuid,
  branch_id       uuid,
  before          jsonb,
  after           jsonb
);
create index audit_logs_row_idx on public.audit_logs (table_name, row_id);
create index audit_logs_at_idx on public.audit_logs (at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_staff_id, at desc);
create index audit_logs_branch_idx on public.audit_logs (branch_id, at desc);

-- Generic row audit. On UPDATE only rows that actually changed are logged, and only the
-- changed columns are kept in before/after to keep the log small.
create or replace function app.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_before jsonb := v_old;
  v_after jsonb := v_new;
  v_branch uuid;
  v_business uuid;
  k text;
begin
  if tg_op = 'UPDATE' then
    v_before := '{}'::jsonb;
    v_after := '{}'::jsonb;
    for k in select jsonb_object_keys(v_new) loop
      if k <> 'updated_at' and (v_old -> k) is distinct from (v_new -> k) then
        v_before := v_before || jsonb_build_object(k, v_old -> k);
        v_after := v_after || jsonb_build_object(k, v_new -> k);
      end if;
    end loop;
    if v_after = '{}'::jsonb then
      return null;
    end if;
  end if;

  v_branch := coalesce(nullif(v_row ->> 'branch_id', ''), nullif(v_row ->> 'home_branch_id', ''),
                       nullif(v_row ->> 'registered_branch_id', ''),
                       case when tg_table_name = 'branches' then v_row ->> 'id' end)::uuid;
  -- Tables without business_id (rooms, branch prices, …) inherit it from their branch.
  v_business := coalesce(
    nullif(v_row ->> 'business_id', '')::uuid,
    (select b.business_id from public.branches b where b.id = v_branch),
    case when tg_table_name = 'businesses' then (v_row ->> 'id')::uuid end
  );

  insert into public.audit_logs (actor_user_id, actor_staff_id, action, table_name, row_id,
                                 business_id, branch_id, before, after)
  values (
    auth.uid(),
    app.staff_id(),
    tg_op,
    tg_table_name,
    -- Composite-key tables have no id: fall back to their leading key column.
    coalesce(v_row ->> 'id', v_row ->> 'service_id', v_row ->> 'package_id', v_row ->> 'staff_id',
             v_row ->> 'patient_id', v_row ->> 'role_key', v_row ->> 'branch_id'),
    v_business,
    v_branch,
    v_before,
    v_after
  );
  return null;
end;
$$;

-- ───────────── Settings (business-wide or per-branch overrides) ─────────────

create table public.settings (
  id           uuid primary key default app.uuid7(),
  business_id  uuid not null references public.businesses (id),
  branch_id    uuid references public.branches (id) on delete cascade,
  key          text not null check (key ~ '^[a-z0-9_.]+$'),
  value        jsonb not null,
  updated_at   timestamptz not null default now(),
  unique nulls not distinct (business_id, branch_id, key)
);
create trigger settings_updated_at before update on public.settings for each row execute function app.set_updated_at();

-- ───────────── DPDP data-subject requests ─────────────

create table public.data_requests (
  id            uuid primary key default app.uuid7(),
  patient_id    uuid not null references public.patients (id),
  kind          text not null check (kind in ('export', 'erasure', 'correction')),
  status        text not null default 'pending' check (status in ('pending', 'in_progress', 'done', 'rejected')),
  notes         text,
  requested_at  timestamptz not null default now(),
  resolved_at   timestamptz,
  resolved_by   uuid references public.staff_profiles (id)
);
create index data_requests_patient_idx on public.data_requests (patient_id);

-- ───────────── Attach audit trigger to sensitive M1 tables ─────────────

create trigger audit after insert or update or delete on public.businesses for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.branches for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.rooms for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.equipment for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.working_hours for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.holidays for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.role_permissions for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.staff_profiles for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.staff_branches for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.patients for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.patient_family for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.services for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.service_branch_prices for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.packages for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.package_branch_prices for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.discount_caps for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.settings for each row execute function app.audit_row();
create trigger audit after insert or update or delete on public.data_requests for each row execute function app.audit_row();

-- ───────────── Grants & RLS ─────────────

revoke all on public.audit_logs, public.settings, public.data_requests from anon;
revoke all on public.audit_logs from authenticated;
grant select on public.audit_logs to authenticated;            -- append-only: written by trigger only
grant select, insert, update, delete on public.settings, public.data_requests to authenticated;

alter table public.audit_logs enable row level security;
alter table public.settings enable row level security;
alter table public.data_requests enable row level security;

-- Super admins read their business's log. Rows with no business are global config
-- (role_permissions, package session plans), also visible to super admins.
create policy audit_logs_select on public.audit_logs for select to authenticated
  using ((select app.is_super_admin())
         and (business_id is null or business_id = (select app.staff_business_id())));

create policy settings_select on public.settings for select to authenticated
  using (business_id = (select app.staff_business_id())
         and (branch_id is null or branch_id in (select app.accessible_branch_ids())));
-- Business-wide settings: super admins. Branch overrides: settings.edit in that branch.
create policy settings_write on public.settings for all to authenticated
  using (business_id = (select app.staff_business_id()) and (
    (select app.is_super_admin())
    or (branch_id is not null and branch_id in (select app.accessible_branch_ids())
        and (select app.has_perm('settings', 'edit')))))
  with check (business_id = (select app.staff_business_id()) and (
    (select app.is_super_admin())
    or (branch_id is not null and branch_id in (select app.accessible_branch_ids())
        and (select app.has_perm('settings', 'edit')))));

create policy data_requests_staff on public.data_requests for all to authenticated
  using ((select app.is_super_admin()) and exists (
    select 1 from public.patients p where p.id = data_requests.patient_id
      and p.business_id = (select app.staff_business_id())))
  with check ((select app.is_super_admin()) and exists (
    select 1 from public.patients p where p.id = data_requests.patient_id
      and p.business_id = (select app.staff_business_id())));
create policy data_requests_self_select on public.data_requests for select to authenticated
  using (patient_id = (select app.patient_id()));
create policy data_requests_self_insert on public.data_requests for insert to authenticated
  with check (patient_id = (select app.patient_id()) and status = 'pending');
