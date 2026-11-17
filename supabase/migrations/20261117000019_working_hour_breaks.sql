-- 019 · Daily breaks inside opening hours. The clinics run split shifts
-- (10:00–13:00 and 16:00–20:00), so working_hours holds the outer window and
-- this table holds the closed gap(s). The slot engine subtracts breaks from the window.

create table public.working_hour_breaks (
  id          uuid primary key default app.uuid7(),
  branch_id   uuid not null references public.branches (id) on delete cascade,
  weekday     smallint not null check (weekday between 0 and 6),
  starts_at   time not null,
  ends_at     time not null,
  label       text not null default 'Break',
  created_at  timestamptz not null default now(),
  check (ends_at > starts_at),
  unique (branch_id, weekday, starts_at)
);
create index working_hour_breaks_branch_idx on public.working_hour_breaks (branch_id, weekday);

create trigger audit after insert or update or delete on public.working_hour_breaks
  for each row execute function app.audit_row();

revoke all on public.working_hour_breaks from anon;
grant select, insert, update, delete on public.working_hour_breaks to authenticated;
alter table public.working_hour_breaks enable row level security;

create policy working_hour_breaks_select on public.working_hour_breaks for select to authenticated
  using (branch_id in (select app.accessible_branch_ids()));
create policy working_hour_breaks_insert on public.working_hour_breaks for insert to authenticated
  with check ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy working_hour_breaks_update on public.working_hour_breaks for update to authenticated
  using ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()))
  with check ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));
create policy working_hour_breaks_delete on public.working_hour_breaks for delete to authenticated
  using ((select app.has_perm('settings', 'edit')) and branch_id in (select app.accessible_branch_ids()));
