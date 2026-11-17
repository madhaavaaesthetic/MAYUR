-- 003 · People & access: roles, permission matrix, staff profiles, branch assignments,
-- the RLS helper functions every later policy uses, and policies for the 002 tables.
--
-- Access model: helpers look up the signed-in user's staff row on each statement
-- (security definer, cached per statement via `(select app.fn())` in policies).
-- Deactivating a staff member therefore revokes access immediately; no JWT claims hook.

-- ───────────────────────── Roles & permission matrix ─────────────────────────

create table public.roles (
  key          text primary key check (key ~ '^[a-z_]+$'),
  label        text not null,
  description  text,
  sort         smallint not null default 0
);

create table public.role_permissions (
  role_key  text not null references public.roles (key) on delete cascade,
  module    text not null,
  action    text not null,
  primary key (role_key, module, action)
);

insert into public.roles (key, label, description, sort) values
  ('super_admin',    'Super Admin',          'Owners. Everything, all branches.', 1),
  ('branch_manager', 'Branch Manager',       'Runs their branches: scheduling, billing, stock, staff, reports.', 2),
  ('doctor',         'Doctor',               'Consultations, prescriptions, treatment plans, photos.', 3),
  ('therapist',      'Therapist',            'Performs sessions, records body areas, consumption and photos.', 4),
  ('front_desk',     'Front Desk',           'Bookings, check-in/out, payment collection, enquiries.', 5),
  ('counsellor',     'Counsellor',           'Enquiries, quotations, follow-ups, package closures.', 6),
  ('pharmacist',     'Pharmacist',           'Pharmacy sales, prescription fulfilment, stock, purchase orders.', 7),
  ('accountant',     'Accountant',           'Read-only billing, GST and collection reports. No clinical data.', 8);

-- super_admin is not listed: app.has_perm() grants it everything.
insert into public.role_permissions (role_key, module, action)
select v.role_key, v.module, a.action
from (values
  ('branch_manager', 'dashboard',    array['view']),
  ('branch_manager', 'appointments', array['view','create','edit','delete','approve','export','manual_slot']),
  ('branch_manager', 'patients',     array['view','create','edit','export','change_phone']),
  ('branch_manager', 'enquiries',    array['view','create','edit','delete','export']),
  ('branch_manager', 'clinical',     array['view']),
  ('branch_manager', 'photos',       array['view']),
  ('branch_manager', 'billing',      array['view','create','edit','approve','export','discount_override','refund']),
  ('branch_manager', 'pharmacy',     array['view','create','edit','delete','approve','export']),
  ('branch_manager', 'catalog',      array['view']),
  ('branch_manager', 'staff',        array['view','create','edit']),
  ('branch_manager', 'messages',     array['view','create']),
  ('branch_manager', 'reports',      array['view','export']),
  ('branch_manager', 'settings',     array['view','edit']),

  ('doctor',     'dashboard',    array['view']),
  ('doctor',     'appointments', array['view','create','edit']),
  ('doctor',     'patients',     array['view','create','edit']),
  ('doctor',     'enquiries',    array['view','create','edit']),
  ('doctor',     'clinical',     array['view','create','edit']),
  ('doctor',     'photos',       array['view','create','edit','export']),
  ('doctor',     'billing',      array['view']),
  ('doctor',     'pharmacy',     array['view']),
  ('doctor',     'catalog',      array['view']),
  ('doctor',     'messages',     array['view','create']),
  ('doctor',     'reports',      array['view']),

  ('therapist',  'dashboard',    array['view']),
  ('therapist',  'appointments', array['view','edit']),
  ('therapist',  'patients',     array['view']),
  ('therapist',  'clinical',     array['view']),
  ('therapist',  'photos',       array['view','create']),
  ('therapist',  'pharmacy',     array['view','consume']),
  ('therapist',  'catalog',      array['view']),

  ('front_desk', 'dashboard',    array['view']),
  ('front_desk', 'appointments', array['view','create','edit','delete']),
  ('front_desk', 'patients',     array['view','create','edit']),
  ('front_desk', 'enquiries',    array['view','create','edit']),
  ('front_desk', 'billing',      array['view','create','edit']),
  ('front_desk', 'pharmacy',     array['view']),
  ('front_desk', 'catalog',      array['view']),
  ('front_desk', 'messages',     array['view','create']),

  ('counsellor', 'dashboard',    array['view']),
  ('counsellor', 'appointments', array['view','create','edit']),
  ('counsellor', 'patients',     array['view','create','edit']),
  ('counsellor', 'enquiries',    array['view','create','edit','delete']),
  ('counsellor', 'clinical',     array['view']),
  ('counsellor', 'billing',      array['view','create']),
  ('counsellor', 'catalog',      array['view']),
  ('counsellor', 'messages',     array['view','create']),

  ('pharmacist', 'dashboard',    array['view']),
  ('pharmacist', 'patients',     array['view']),
  ('pharmacist', 'clinical',     array['view']),
  ('pharmacist', 'billing',      array['view','create']),
  ('pharmacist', 'pharmacy',     array['view','create','edit','delete','approve','export','consume']),
  ('pharmacist', 'catalog',      array['view']),

  ('accountant', 'dashboard',    array['view']),
  ('accountant', 'patients',     array['view']),
  ('accountant', 'billing',      array['view','export']),
  ('accountant', 'reports',      array['view','export'])
) as v (role_key, module, actions)
cross join lateral unnest(v.actions) as a (action);

-- ───────────────────────── Staff ─────────────────────────

create table public.staff_profiles (
  id               uuid primary key default app.uuid7(),
  user_id          uuid unique references auth.users (id) on delete set null,
  business_id      uuid not null references public.businesses (id),
  role_key         text not null references public.roles (key),
  home_branch_id   uuid not null references public.branches (id),
  full_name        text not null,
  phone            text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  email            text check (email is null or email = lower(email)),
  specialization   text,
  registration_no  text,
  photo_url        text,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index staff_profiles_business_idx on public.staff_profiles (business_id);
create index staff_profiles_home_branch_idx on public.staff_profiles (home_branch_id);

-- Extra branches beyond the home branch.
create table public.staff_branches (
  staff_id   uuid not null references public.staff_profiles (id) on delete cascade,
  branch_id  uuid not null references public.branches (id) on delete cascade,
  primary key (staff_id, branch_id)
);
create index staff_branches_branch_idx on public.staff_branches (branch_id);

create table public.staff_off_days (
  id          uuid primary key default app.uuid7(),
  staff_id    uuid not null references public.staff_profiles (id) on delete cascade,
  date        date not null,
  reason      text,
  created_at  timestamptz not null default now(),
  unique (staff_id, date)
);

create trigger staff_profiles_updated_at before update on public.staff_profiles
  for each row execute function app.set_updated_at();

-- ───────────────────────── RLS helper functions ─────────────────────────
-- security definer so they can read staff_profiles without tripping its own RLS.

create or replace function app.staff_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select sp.id from public.staff_profiles sp
  where sp.user_id = auth.uid() and sp.is_active
$$;

create or replace function app.staff_business_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select sp.business_id from public.staff_profiles sp
  where sp.user_id = auth.uid() and sp.is_active
$$;

create or replace function app.staff_role()
returns text language sql stable security definer set search_path = '' as $$
  select sp.role_key from public.staff_profiles sp
  where sp.user_id = auth.uid() and sp.is_active
$$;

create or replace function app.is_super_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select sp.role_key = 'super_admin' from public.staff_profiles sp
     where sp.user_id = auth.uid() and sp.is_active),
    false)
$$;

-- Branches the signed-in staff member may act in: all of the business for super admins,
-- otherwise home branch + extra assignments. Use as `branch_id in (select app.accessible_branch_ids())`.
create or replace function app.accessible_branch_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  with me as (
    select sp.id, sp.business_id, sp.home_branch_id, sp.role_key
    from public.staff_profiles sp
    where sp.user_id = auth.uid() and sp.is_active
  )
  select b.id from public.branches b, me
    where me.role_key = 'super_admin' and b.business_id = me.business_id
  union
  select me.home_branch_id from me
  union
  select sb.branch_id from public.staff_branches sb join me on me.id = sb.staff_id
$$;

create or replace function app.has_perm(p_module text, p_action text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff_profiles sp
    where sp.user_id = auth.uid() and sp.is_active
      and (
        sp.role_key = 'super_admin'
        or exists (
          select 1 from public.role_permissions rp
          where rp.role_key = sp.role_key and rp.module = p_module and rp.action = p_action
        )
      )
  )
$$;

revoke all on function app.staff_id(), app.staff_business_id(), app.staff_role(), app.is_super_admin(),
  app.accessible_branch_ids(), app.has_perm(text, text) from public, anon;
grant execute on function app.staff_id(), app.staff_business_id(), app.staff_role(), app.is_super_admin(),
  app.accessible_branch_ids(), app.has_perm(text, text) to authenticated, service_role;

-- ───────────────────────── Grants (Data API) ─────────────────────────
-- anon never touches app tables; authenticated is filtered by RLS.

revoke all on public.businesses, public.branches, public.rooms, public.equipment, public.working_hours,
  public.holidays, public.roles, public.role_permissions, public.staff_profiles, public.staff_branches,
  public.staff_off_days from anon;
grant select, insert, update, delete on public.businesses, public.branches, public.rooms, public.equipment,
  public.working_hours, public.holidays, public.roles, public.role_permissions, public.staff_profiles,
  public.staff_branches, public.staff_off_days to authenticated;

-- ───────────────────────── Policies: organization (002) ─────────────────────────

create policy businesses_select on public.businesses for select to authenticated
  using (id = (select app.staff_business_id()));
create policy businesses_update on public.businesses for update to authenticated
  using ((select app.is_super_admin()) and id = (select app.staff_business_id()))
  with check (id = (select app.staff_business_id()));

-- Every staff member sees the branch list of their business (names for switchers and reports).
create policy branches_select on public.branches for select to authenticated
  using (business_id = (select app.staff_business_id()));
create policy branches_insert on public.branches for insert to authenticated
  with check ((select app.is_super_admin()) and business_id = (select app.staff_business_id()));
create policy branches_update on public.branches for update to authenticated
  using ((select app.has_perm('settings', 'edit')) and id in (select app.accessible_branch_ids()))
  with check (business_id = (select app.staff_business_id()));

-- rooms, equipment, holidays: same shape — read in your branches, edit with settings.edit.
create policy rooms_select on public.rooms for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()));
create policy rooms_write on public.rooms for all to authenticated
  using ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));

create policy equipment_select on public.equipment for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()));
create policy equipment_write on public.equipment for all to authenticated
  using ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));

create policy working_hours_select on public.working_hours for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()));
create policy working_hours_write on public.working_hours for all to authenticated
  using ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));

create policy holidays_select on public.holidays for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()));
create policy holidays_write on public.holidays for all to authenticated
  using ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));

-- ───────────────────────── Policies: people ─────────────────────────

alter table public.roles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.staff_profiles enable row level security;
alter table public.staff_branches enable row level security;
alter table public.staff_off_days enable row level security;

create policy roles_select on public.roles for select to authenticated
  using ((select app.staff_id()) is not null);
create policy roles_write on public.roles for all to authenticated
  using ((select app.is_super_admin())) with check ((select app.is_super_admin()));

create policy role_permissions_select on public.role_permissions for select to authenticated
  using ((select app.staff_id()) is not null);
create policy role_permissions_write on public.role_permissions for all to authenticated
  using ((select app.is_super_admin())) with check ((select app.is_super_admin()));

-- Staff directory is business-wide (needed to schedule doctors across branches).
create policy staff_profiles_select on public.staff_profiles for select to authenticated
  using (business_id = (select app.staff_business_id()) or user_id = (select auth.uid()));

-- Only super admins can create or promote super admins, branch managers and accountants.
-- A manager may still edit their own row as long as they keep their current role.
create policy staff_profiles_insert on public.staff_profiles for insert to authenticated
  with check (
    (select app.has_perm('staff', 'create'))
    and business_id = (select app.staff_business_id())
    and home_branch_id in (select app.accessible_branch_ids())
    and ((select app.is_super_admin()) or role_key not in ('super_admin', 'branch_manager', 'accountant'))
  );
create policy staff_profiles_update on public.staff_profiles for update to authenticated
  using (
    (select app.has_perm('staff', 'edit'))
    and home_branch_id in (select app.accessible_branch_ids())
  )
  with check (
    business_id = (select app.staff_business_id())
    and home_branch_id in (select app.accessible_branch_ids())
    and (
      (select app.is_super_admin())
      or role_key not in ('super_admin', 'branch_manager', 'accountant')
      or (id = (select app.staff_id()) and role_key = (select app.staff_role()))
    )
  );
create policy staff_profiles_delete on public.staff_profiles for delete to authenticated
  using ((select app.is_super_admin()) and business_id = (select app.staff_business_id()));

create policy staff_branches_select on public.staff_branches for select to authenticated
  using (exists (
    select 1 from public.staff_profiles sp
    where sp.id = staff_branches.staff_id and sp.business_id = (select app.staff_business_id())
  ));
create policy staff_branches_write on public.staff_branches for all to authenticated
  using ((select app.has_perm('staff', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('staff', 'edit')) and branch_id in (select app.accessible_branch_ids()));

create policy staff_off_days_select on public.staff_off_days for select to authenticated
  using (exists (
    select 1 from public.staff_profiles sp
    where sp.id = staff_off_days.staff_id and sp.business_id = (select app.staff_business_id())
  ));
-- Managers edit off-days for staff homed in their branches; anyone can manage their own.
create policy staff_off_days_write on public.staff_off_days for all to authenticated
  using (
    staff_id = (select app.staff_id())
    or ((select app.has_perm('staff', 'edit')) and exists (
      select 1 from public.staff_profiles sp
      where sp.id = staff_off_days.staff_id
        and sp.home_branch_id in (select app.accessible_branch_ids())
    ))
  )
  with check (
    staff_id = (select app.staff_id())
    or ((select app.has_perm('staff', 'edit')) and exists (
      select 1 from public.staff_profiles sp
      where sp.id = staff_off_days.staff_id
        and sp.home_branch_id in (select app.accessible_branch_ids())
    ))
  );
