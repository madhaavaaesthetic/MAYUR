-- 005 · Catalog: service categories, services, body parts, packages with session plans,
-- per-branch prices, eligible rooms, and discount caps.
-- Money is stored in paise (bigint). GST rate is a percentage (e.g. 18.00).

create table public.service_categories (
  id           uuid primary key default app.uuid7(),
  business_id  uuid not null references public.businesses (id),
  name         text not null,
  sort         smallint not null default 0,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (business_id, name)
);

create table public.services (
  id                   uuid primary key default app.uuid7(),
  business_id          uuid not null references public.businesses (id),
  category_id          uuid not null references public.service_categories (id),
  code                 text not null,
  name                 text not null,
  description          text,
  sac_code             text check (sac_code is null or sac_code ~ '^[0-9]{4,8}$'),
  duration_minutes     integer not null check (duration_minutes > 0 and duration_minutes <= 720),
  gst_rate             numeric(5, 2) not null default 18 check (gst_rate between 0 and 40),
  requires_staff_role  text references public.roles (key),
  is_active            boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (business_id, code)
);
create index services_category_idx on public.services (category_id);
create index services_name_trgm on public.services using gin (name extensions.gin_trgm_ops);

create table public.service_branch_prices (
  service_id    uuid not null references public.services (id) on delete cascade,
  branch_id     uuid not null references public.branches (id) on delete cascade,
  price_paise   bigint not null check (price_paise >= 0),
  is_available  boolean not null default true,
  updated_at    timestamptz not null default now(),
  primary key (service_id, branch_id)
);
create index service_branch_prices_branch_idx on public.service_branch_prices (branch_id);

create table public.service_rooms (
  service_id  uuid not null references public.services (id) on delete cascade,
  room_id     uuid not null references public.rooms (id) on delete cascade,
  primary key (service_id, room_id)
);

-- Hierarchical body map (Face → Forehead, Cheeks …) for plans, session completion and photos.
create table public.body_parts (
  id           uuid primary key default app.uuid7(),
  business_id  uuid not null references public.businesses (id),
  parent_id    uuid references public.body_parts (id),
  code         text not null,
  name         text not null,
  sort         smallint not null default 0,
  is_active    boolean not null default true,
  unique (business_id, code),
  check (parent_id is null or parent_id <> id)
);
create index body_parts_parent_idx on public.body_parts (parent_id);

create table public.packages (
  id              uuid primary key default app.uuid7(),
  business_id     uuid not null references public.businesses (id),
  category_id     uuid not null references public.service_categories (id),
  code            text not null,
  name            text not null,
  description     text,
  total_sessions  integer not null check (total_sessions between 1 and 100),
  validity_days   integer check (validity_days is null or validity_days > 0),
  gst_rate        numeric(5, 2) not null default 18 check (gst_rate between 0 and 40),
  -- Pre-crafted packages (seasonal, indication, bestseller) are centrally controlled.
  kind            text not null default 'custom' check (kind in ('custom', 'seasonal', 'indication', 'bestseller')),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (business_id, code)
);

create table public.package_branch_prices (
  package_id    uuid not null references public.packages (id) on delete cascade,
  branch_id     uuid not null references public.branches (id) on delete cascade,
  price_paise   bigint not null check (price_paise >= 0),
  is_available  boolean not null default true,
  updated_at    timestamptz not null default now(),
  primary key (package_id, branch_id)
);

create table public.package_rooms (
  package_id  uuid not null references public.packages (id) on delete cascade,
  room_id     uuid not null references public.rooms (id) on delete cascade,
  primary key (package_id, room_id)
);

-- Session plan: gap_days counts from the previous session (session 1 is usually 0).
create table public.package_session_templates (
  id          uuid primary key default app.uuid7(),
  package_id  uuid not null references public.packages (id) on delete cascade,
  seq         integer not null check (seq >= 1),
  name        text not null,
  gap_days    integer not null default 0 check (gap_days >= 0),
  unique (package_id, seq)
);

create table public.package_session_template_services (
  template_id  uuid not null references public.package_session_templates (id) on delete cascade,
  service_id   uuid not null references public.services (id),
  primary key (template_id, service_id)
);

-- Max discount staff may give without an override (Cliniceo "capping on maximum discount").
-- Most specific scope wins: service/package > category > global.
create table public.discount_caps (
  id           uuid primary key default app.uuid7(),
  business_id  uuid not null references public.businesses (id),
  scope        text not null check (scope in ('global', 'category', 'service', 'package')),
  ref_id       uuid,
  max_percent  numeric(5, 2) not null check (max_percent between 0 and 100),
  updated_at   timestamptz not null default now(),
  unique nulls not distinct (business_id, scope, ref_id),
  check ((scope = 'global') = (ref_id is null))
);

create trigger service_categories_updated_at before update on public.service_categories for each row execute function app.set_updated_at();
create trigger services_updated_at before update on public.services for each row execute function app.set_updated_at();
create trigger service_branch_prices_updated_at before update on public.service_branch_prices for each row execute function app.set_updated_at();
create trigger packages_updated_at before update on public.packages for each row execute function app.set_updated_at();
create trigger package_branch_prices_updated_at before update on public.package_branch_prices for each row execute function app.set_updated_at();
create trigger discount_caps_updated_at before update on public.discount_caps for each row execute function app.set_updated_at();

-- ───────────── Grants & RLS ─────────────
-- Read: any staff of the business. Write: catalog.* permission (super admins by default).
-- Branch prices: managers may edit prices of their own branches with catalog.edit.

revoke all on public.service_categories, public.services, public.service_branch_prices, public.service_rooms,
  public.body_parts, public.packages, public.package_branch_prices, public.package_rooms,
  public.package_session_templates, public.package_session_template_services, public.discount_caps from anon;
grant select, insert, update, delete on public.service_categories, public.services, public.service_branch_prices,
  public.service_rooms, public.body_parts, public.packages, public.package_branch_prices, public.package_rooms,
  public.package_session_templates, public.package_session_template_services, public.discount_caps to authenticated;

alter table public.service_categories enable row level security;
alter table public.services enable row level security;
alter table public.service_branch_prices enable row level security;
alter table public.service_rooms enable row level security;
alter table public.body_parts enable row level security;
alter table public.packages enable row level security;
alter table public.package_branch_prices enable row level security;
alter table public.package_rooms enable row level security;
alter table public.package_session_templates enable row level security;
alter table public.package_session_template_services enable row level security;
alter table public.discount_caps enable row level security;

-- Business-level tables
create policy service_categories_select on public.service_categories for select to authenticated
  using (business_id = (select app.staff_business_id()));
create policy service_categories_write on public.service_categories for all to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')))
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));

create policy services_select on public.services for select to authenticated
  using (business_id = (select app.staff_business_id()));
create policy services_write on public.services for all to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')))
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));

create policy body_parts_select on public.body_parts for select to authenticated
  using (business_id = (select app.staff_business_id()));
create policy body_parts_write on public.body_parts for all to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')))
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));

create policy packages_select on public.packages for select to authenticated
  using (business_id = (select app.staff_business_id()));
create policy packages_write on public.packages for all to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')))
  with check (business_id = (select app.staff_business_id()) and (select app.has_perm('catalog', 'edit')));

-- Discount caps are owner policy: super admins only.
create policy discount_caps_select on public.discount_caps for select to authenticated
  using (business_id = (select app.staff_business_id()));
create policy discount_caps_write on public.discount_caps for all to authenticated
  using (business_id = (select app.staff_business_id()) and (select app.is_super_admin()))
  with check (business_id = (select app.staff_business_id()) and (select app.is_super_admin()));

-- Branch-level price tables
create policy service_branch_prices_select on public.service_branch_prices for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()));
create policy service_branch_prices_write on public.service_branch_prices for all to authenticated
  using ((select app.has_perm('catalog', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('catalog', 'edit')) and branch_id in (select app.accessible_branch_ids()));

create policy package_branch_prices_select on public.package_branch_prices for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()));
create policy package_branch_prices_write on public.package_branch_prices for all to authenticated
  using ((select app.has_perm('catalog', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('catalog', 'edit')) and branch_id in (select app.accessible_branch_ids()));

-- Room links: visible/editable when the room is in one of your branches.
create policy service_rooms_select on public.service_rooms for select to authenticated
  using (exists (select 1 from public.rooms r where r.id = service_rooms.room_id
                 and r.branch_id in (select app.accessible_branch_ids())));
create policy service_rooms_write on public.service_rooms for all to authenticated
  using ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.rooms r where r.id = service_rooms.room_id
                 and r.branch_id in (select app.accessible_branch_ids())))
  with check ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.rooms r where r.id = service_rooms.room_id
                 and r.branch_id in (select app.accessible_branch_ids())));

create policy package_rooms_select on public.package_rooms for select to authenticated
  using (exists (select 1 from public.rooms r where r.id = package_rooms.room_id
                 and r.branch_id in (select app.accessible_branch_ids())));
create policy package_rooms_write on public.package_rooms for all to authenticated
  using ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.rooms r where r.id = package_rooms.room_id
                 and r.branch_id in (select app.accessible_branch_ids())))
  with check ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.rooms r where r.id = package_rooms.room_id
                 and r.branch_id in (select app.accessible_branch_ids())));

-- Session plans follow their package.
create policy package_session_templates_select on public.package_session_templates for select to authenticated
  using (exists (select 1 from public.packages p where p.id = package_session_templates.package_id
                 and p.business_id = (select app.staff_business_id())));
create policy package_session_templates_write on public.package_session_templates for all to authenticated
  using ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.packages p
                 where p.id = package_session_templates.package_id and p.business_id = (select app.staff_business_id())))
  with check ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.packages p
                 where p.id = package_session_templates.package_id and p.business_id = (select app.staff_business_id())));

create policy package_session_template_services_select on public.package_session_template_services for select to authenticated
  using (exists (select 1 from public.package_session_templates t join public.packages p on p.id = t.package_id
                 where t.id = package_session_template_services.template_id and p.business_id = (select app.staff_business_id())));
create policy package_session_template_services_write on public.package_session_template_services for all to authenticated
  using ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.package_session_templates t
                 join public.packages p on p.id = t.package_id
                 where t.id = package_session_template_services.template_id and p.business_id = (select app.staff_business_id())))
  with check ((select app.has_perm('catalog', 'edit')) and exists (select 1 from public.package_session_templates t
                 join public.packages p on p.id = t.package_id
                 where t.id = package_session_template_services.template_id and p.business_id = (select app.staff_business_id())));
