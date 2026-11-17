-- 001 · Foundation: private helper schema, UUIDv7, updated_at trigger, search extension.

create extension if not exists pg_trgm with schema extensions;

-- Helper functions live in `app`, which the Data API does not expose.
create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

-- Time-ordered UUIDs (v7) keep primary-key indexes compact on insert-heavy tables.
create or replace function app.uuid7()
returns uuid
language sql
volatile
set search_path = ''
as $$
  select encode(
    set_bit(
      set_bit(
        overlay(
          uuid_send(gen_random_uuid())
          placing substring(int8send(floor(extract(epoch from clock_timestamp()) * 1000)::bigint) from 3)
          from 1 for 6
        ),
        52, 1
      ),
      53, 1
    ),
    'hex'
  )::uuid;
$$;

create or replace function app.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

grant execute on function app.uuid7() to authenticated, service_role;
