-- 002 · Organization: businesses (brands) → branches → rooms, equipment, hours, holidays.
-- RLS policies for these tables are created in 003, once the staff helper functions exist.

create table public.businesses (
  id          uuid primary key default app.uuid7(),
  name        text not null,
  legal_name  text,
  logo_url    text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.branches (
  id              uuid primary key default app.uuid7(),
  business_id     uuid not null references public.businesses (id),
  code            text not null check (code ~ '^[A-Z0-9]{2,6}$'),
  name            text not null,
  address         jsonb not null default '{}'::jsonb,
  gstin           text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  -- First two GSTIN digits = state code; decides CGST+SGST vs IGST.
  gst_state_code  text generated always as (left(gstin, 2)) stored,
  timezone        text not null default 'Asia/Kolkata',
  phone           text,
  email           text,
  invoice_prefix  text not null check (invoice_prefix ~ '^[A-Z0-9/-]{2,16}$'),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (business_id, code)
);
create index branches_business_idx on public.branches (business_id);

create table public.rooms (
  id          uuid primary key default app.uuid7(),
  branch_id   uuid not null references public.branches (id),
  name        text not null,
  space_type  text not null default 'procedure'
              check (space_type in ('consultation', 'counselling', 'procedure', 'laser', 'ot', 'other')),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (branch_id, name)
);

create table public.equipment (
  id          uuid primary key default app.uuid7(),
  branch_id   uuid not null references public.branches (id),
  name        text not null,
  kind        text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (branch_id, name)
);

-- weekday: 0 = Sunday … 6 = Saturday (matches JS Date#getDay and Postgres extract(dow)).
create table public.working_hours (
  branch_id   uuid not null references public.branches (id) on delete cascade,
  weekday     smallint not null check (weekday between 0 and 6),
  is_closed   boolean not null default false,
  opens_at    time,
  closes_at   time,
  updated_at  timestamptz not null default now(),
  primary key (branch_id, weekday),
  check (is_closed or (opens_at is not null and closes_at is not null and closes_at > opens_at))
);

create table public.holidays (
  id          uuid primary key default app.uuid7(),
  branch_id   uuid not null references public.branches (id) on delete cascade,
  date        date not null,
  label       text not null,
  created_at  timestamptz not null default now(),
  unique (branch_id, date)
);

create trigger businesses_updated_at before update on public.businesses for each row execute function app.set_updated_at();
create trigger branches_updated_at before update on public.branches for each row execute function app.set_updated_at();
create trigger rooms_updated_at before update on public.rooms for each row execute function app.set_updated_at();
create trigger equipment_updated_at before update on public.equipment for each row execute function app.set_updated_at();
create trigger working_hours_updated_at before update on public.working_hours for each row execute function app.set_updated_at();

alter table public.businesses enable row level security;
alter table public.branches enable row level security;
alter table public.rooms enable row level security;
alter table public.equipment enable row level security;
alter table public.working_hours enable row level security;
alter table public.holidays enable row level security;
